import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Effect, FileSystem } from "effect";
import { labsCatalogArgs } from "./fixtures/labs-source";
import { CLI } from "./harness";

layer(CLI.layer)("generated Effect UI client", (it) => {
  it.effect(
    "prerenders the Hello panel for both new and existing clients",
    () =>
      Effect.gen(function* () {
        const cli = yield* CLI;
        const fs = yield* FileSystem.FileSystem;

        for (const scenario of [
          {
            project: "effect-ui-fresh",
            target: "client-effect-ui/web:client-effect-ui-http-api",
          },
          { project: "effect-ui-add", target: "client-effect-ui/web" },
        ]) {
          const created = yield* cli.run(
            "create",
            scenario.project,
            ...labsCatalogArgs,
            "--root",
            cli.workdir,
            "--target",
            scenario.target,
            "--target",
            "server/api:server-http-api",
            "--yes",
            "--no-git",
          );

          assert.equal(created.exitCode, 0, created.stdout + created.stderr);

          yield* cli.withinProject(scenario.project, function* (project) {
            let heading = "Effect UI";

            if (scenario.project === "effect-ui-add") {
              yield* project.expectFileNotExists("apps/web/src/hello.ts");

              const app = project.dir + "/apps/web/src/app.ts";
              const original = yield* fs.readFileString(app).pipe(Effect.orDie);

              heading = "My Effect UI";
              yield* project.writeFile(
                "apps/web/src/app.ts",
                original.replace('h.h1("Effect UI")', 'h.h1("My Effect UI")'),
              );

              const added = yield* cli.run(
                "add",
                "--root",
                project.dir,
                "--target",
                "client-effect-ui/web:client-effect-ui-http-api",
                "--yes",
                "--trust",
              );

              assert.equal(added.exitCode, 0, added.stdout + added.stderr);
            }

            yield* project.expectTypeCheckPasses();
            yield* project.expectCommandSucceeds(
              "prerender the client without an API server",
              "bun",
              "run",
              "--cwd",
              "apps/web",
              "build",
            );
            yield* project.expectFileContaining(
              "apps/web/dist/index.html",
              heading,
            );
            yield* project.expectFileContaining(
              "apps/web/dist/index.html",
              "Send request",
            );
            yield* project.expectFileContaining(
              "apps/web/dist/index.html",
              'id="state"',
            );
          });
        }
      }).pipe(Effect.provide(NodeServices.layer)),
    { timeout: 120_000 },
  );
});
