import { assert, it, vi } from "@effect/vitest";
import { CatalogNotFound } from "@repo/domain/Catalog";
import { Finalizer } from "@repo/scaffold/Finalize";
import { Effect, Layer } from "effect";

const missingModule = new CatalogNotFound({
  catalog: "module",
  entity: "module",
  id: "missing-finalize-module",
});

vi.doMock("../../src/services", async (importOriginal) => {
  const services = await importOriginal<typeof import("../../src/services")>();

  return {
    ...services,
    commandServicesLayer: (
      ...args: Parameters<typeof services.commandServicesLayer>
    ) =>
      Layer.merge(
        services.commandServicesLayer(...args),
        Layer.succeed(Finalizer, {
          scripts: () => Effect.fail(missingModule),
          executeScoped: () => Effect.die("Finalize should not execute"),
          collectNextSteps: () =>
            Effect.die("Finalize should not collect next steps"),
        }),
      ),
  };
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
