import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Effect, FileSystem } from "effect";
import { CLI } from "./harness";

layer(CLI.layer)("generated terminal chat telemetry", (it) => {
  it.effect(
    "records reported errors in traces-only turns",
    () =>
      Effect.gen(function* () {
        const cli = yield* CLI;
        const fs = yield* FileSystem.FileSystem;
        const name = "terminal-traces";

        const created = yield* cli.run(
          "create",
          name,
          "--root",
          cli.workdir,
          "--runtime",
          "bun",
          "--target",
          "cli/terminal:cli-command-chat-terminal",
          "--telemetry",
          "traces",
          "--yes",
          "--no-git",
        );

        assert.equal(created.exitCode, 0, created.stdout + created.stderr);

        const fixture = yield* fs.readFileString(
          new URL("./fixtures/chat-terminal-telemetry.ts.txt", import.meta.url)
            .pathname,
        );

        yield* cli.withinProject(name, function* (project) {
          yield* project.writeFile("chat-terminal-telemetry.ts", fixture);
          yield* project.expectCommandSucceeds(
            "observe the actual missing-key error and normal terminal turn traces",
            "bun",
            "chat-terminal-telemetry.ts",
          );
        });
      }).pipe(Effect.provide(NodeServices.layer)),
    { timeout: 120_000 },
  );
});
