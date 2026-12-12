import { assert, it, vi } from "@effect/vitest";
import { CatalogNotFound } from "@repo/domain/Catalog";
import { Finalizer } from "@repo/scaffold/Finalize";
import { Effect, Layer } from "effect";
import type * as Services from "../../src/services";

const missingModule = new CatalogNotFound({
  catalog: "module",
  entity: "module",
  id: "missing-finalize-module",
});

// oxlint-disable-next-line anti-slop/no-module-mocking -- Plan and create construct Finalizer inside their command layers. Force preparation to fail in both commands.
vi.doMock("../../src/services", async (importOriginal) => {
  const services = await importOriginal<typeof Services>();

  const mocked: typeof services = {
    ...services,
    commandServicesLayer: (selection) =>
      Layer.merge(
        services.commandServicesLayer(selection),
        Layer.succeed(Finalizer, {
          scripts: Effect.fn("Finalizer.scripts")(() =>
            Effect.fail(missingModule),
          ),
          executeScoped: Effect.fn("Finalizer.executeScoped")(() =>
            Effect.die("Finalize should not execute"),
          ),
          collectNextSteps: Effect.fn("Finalizer.collectNextSteps")(() =>
            Effect.die("Finalize should not collect next steps"),
          ),
        }),
      ),
  };

  return mocked;
});

const { catalogSourcesFixture, withNodeServices } =
  await import("../fixtures/catalogSources");

it.effect(
  "surfaces Finalize preparation failures in plan and before Apply",
  () =>
    withNodeServices(
      Effect.gen(function* () {
        const { runFailing, directory, fs, path } =
          yield* catalogSourcesFixture;

        const root = path.join(directory, "broken-finalize");

        const planned = yield* runFailing(
          ["plan", "--root", root, "--format", "raw"],
          {
            stdin: {
              config: { name: "broken-finalize", runtime: { _tag: "bun" } },
              selection: {
                targets: [
                  {
                    identity: { kind: "package", name: "domain" },
                    modules: [{ id: "domain-api-contracts" }],
                  },
                ],
              },
            },
          },
        );

        assert.strictEqual(planned.error, missingModule);
        assert.isEmpty(planned.stdout);

        const created = yield* runFailing([
          "create",
          "broken-finalize",
          "--root",
          directory,
          "--yes",
          "--no-git",
          "--target",
          "package/domain:domain-api-contracts",
        ]);

        assert.strictEqual(created.error, missingModule);
        assert.isEmpty(created.executed);
        assert.isFalse(yield* fs.exists(path.join(root, "package.json")));
      }),
    ),
);
