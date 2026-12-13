import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Effect, FileSystem } from "effect";
import { CLI } from "./harness";

layer(CLI.layer)("generated HTTP response telemetry", (it) => {
  for (const runtime of ["bun", "node"] as const) {
    it.effect(
      `records a streamed response when its body finishes on ${runtime}`,
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const fs = yield* FileSystem.FileSystem;
          const name = `http-telemetry-${runtime}`;

          const packageManager =
            runtime === "node" ? ["--package-manager", "npm"] : [];

          const created = yield* cli.run(
            "create",
            name,
            "--root",
            cli.workdir,
            "--runtime",
            runtime,
            ...packageManager,
            "--target",
            "server/api:server-http-rpc",
            "--telemetry",
            "metrics",
            "--yes",
            "--no-git",
          );

          assert.equal(created.exitCode, 0, created.stdout + created.stderr);

          const fixture = yield* fs.readFileString(
            new URL(
              "./fixtures/http-response-telemetry.ts.txt",
              import.meta.url,
            ).pathname,
          );

          yield* cli.withinProject(name, function* (project) {
            yield* project.writeFile("http-response-telemetry.ts", fixture);

            const command =
              runtime === "node" ? ["node", "--import", "tsx"] : ["bun"];

            yield* project.expectCommandSucceeds(
              "check HTTP metrics at stream completion",
              ...command,
              "http-response-telemetry.ts",
            );
          });
        }).pipe(Effect.provide(NodeServices.layer)),
    );
  }
});
