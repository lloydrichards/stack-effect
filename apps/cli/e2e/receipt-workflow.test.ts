import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Effect, FileSystem } from "effect";
import { labsCatalogArgs } from "./fixtures/labs-source";
import { CLI } from "./harness";

layer(CLI.layer)("generated receipt workflow", (it) => {
  it.effect(
    "resumes a scheduled write retry in a new SQLite process",
    () =>
      Effect.gen(function* () {
        const cli = yield* CLI;

        const created = yield* cli.run(
          "create",
          "receipt-retry",
          ...labsCatalogArgs,
          "--root",
          cli.workdir,
          "--target",
          "cli/tools:cli-workflow-receipt",
          "--yes",
          "--no-git",
        );

        assert.equal(created.exitCode, 0, created.stdout + created.stderr);

        const fs = yield* FileSystem.FileSystem;

        const fixture = yield* fs.readFileString(
          new URL("./fixtures/receipt-retry.ts.txt", import.meta.url).pathname,
        );

        yield* cli.withinProject("receipt-retry", function* (project) {
          yield* project.writeFile("receipt-retry.ts", fixture);
          yield* project.expectCommandSucceeds(
            "persist the pending retry",
            "bun",
            "receipt-retry.ts",
            "suspend",
          );
          yield* project.expectCommandSucceeds(
            "complete the retry after restart",
            "bun",
            "receipt-retry.ts",
            "resume",
          );
        });
      }).pipe(Effect.provide(NodeServices.layer)),
    { timeout: 120_000 },
  );
});
