import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Effect, FileSystem } from "effect";
import { CLI } from "./harness";

layer(CLI.layer)("generated Hello API", (it) => {
  it.effect("rate limits Hello and keeps the health endpoint available", () =>
    Effect.gen(function* () {
      const cli = yield* CLI;
      const fs = yield* FileSystem.FileSystem;

      const created = yield* cli.run(
        "create",
        "hello-rate-limit",
        "--root",
        cli.workdir,
        "--runtime",
        "bun",
        "--target",
        "server/api:server-http-api",
        "--yes",
        "--no-git",
      );

      assert.equal(created.exitCode, 0, created.stdout + created.stderr);

      const fixture = yield* fs.readFileString(
        new URL("./fixtures/hello-rate-limit.ts.txt", import.meta.url).pathname,
      );

      yield* cli.withinProject("hello-rate-limit", function* (project) {
        yield* project.writeFile("hello-rate-limit.ts", fixture);
        yield* project.expectCommandSucceeds(
          "check the generated Hello rate limiter",
          "bun",
          "hello-rate-limit.ts",
        );
      });
    }).pipe(Effect.provide(NodeServices.layer)),
  );
});
