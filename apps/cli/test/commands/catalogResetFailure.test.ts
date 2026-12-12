import { assert, it, vi } from "@effect/vitest";
import { ApplyResult } from "@repo/domain/Apply";
import { RepositoryPath } from "@repo/domain/Plan";
import { Applier } from "@repo/scaffold/Apply";
import { Effect, Layer } from "effect";
import type * as Services from "../../src/services";

// Only the first Apply reports a failed write; later runs apply normally.
let failNextApply = true;

// oxlint-disable-next-line anti-slop/no-module-mocking -- Reset constructs Applier inside the command. Replace it here to simulate one failed write before a retry.
vi.doMock("../../src/services", async (importOriginal) => {
  const services = await importOriginal<typeof Services>();

  const mocked: typeof services = {
    ...services,
    commandServicesLayer: (selection) => {
      const base = services.commandServicesLayer(selection);

      const failingApplier = Layer.effect(
        Applier,
        Effect.gen(function* () {
          const real = yield* Applier;

          return {
            ...real,
            apply: Effect.fn("Applier.apply")(
              (input: Parameters<typeof real.apply>[0]) =>
                real.apply(input).pipe(
                  Effect.map((result) => {
                    if (!failNextApply) return result;
                    failNextApply = false;

                    return new ApplyResult({
                      created: result.created,
                      modified: result.modified,
                      skipped: result.skipped,
                      failed: [
                        {
                          path: RepositoryPath.make("broken.txt"),
                          reason: "Could not write broken.txt.",
                          causes: ["ENOSPC: no space left on device"],
                        },
                      ],
                    });
                  }),
                ),
            ),
          };
        }),
      ).pipe(Layer.provide(base));

      return Layer.merge(base, failingApplier);
    },
  };

  return mocked;
});

const { catalogSourcesFixture, errorMessage, withNodeServices } =
  await import("../fixtures/catalogSources");

it.effect(
  "should fail a reset with failed writes before Finalize and allow a rerun",
  () =>
    withNodeServices(
      Effect.gen(function* () {
        const { run, runFailing, directory, fs, path } =
          yield* catalogSourcesFixture;

        const root = path.join(directory, "catalog-built");
        const args = ["catalog", "workspace", "reset", "--root", root];

        const failed = yield* runFailing(args);

        assert.propertyVal(failed.error, "_tag", "ApplyError");
        assert.include(errorMessage(failed.error), "Failed: broken.txt");
        assert.include(
          errorMessage(failed.error),
          "Caused by: ENOSPC: no space left on device",
        );
        assert.deepStrictEqual(failed.executed, []);
        assert.isFalse(yield* fs.exists(path.join(root, ".git")));

        const rerun = yield* run(args);

        assert.include(
          rerun.executed.map(({ command }) => command),
          "git init --initial-branch=main",
        );
        assert.include(
          yield* fs.readFileString(
            path.join(root, ".catalog-build-manifest.json"),
          ),
          '"moduleId"',
        );
      }),
    ),
  60_000,
);
