import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Effect, FileSystem } from "effect";
import { labsCatalogArgs } from "./fixtures/labs-source";
import { CLI } from "./harness";

layer(CLI.layer)("generated AI chat", (it) => {
  it.effect(
    "records the stream outcomes seen by the React and Foldkit browser clients",
    () =>
      Effect.gen(function* () {
        const cli = yield* CLI;
        const fs = yield* FileSystem.FileSystem;
        const name = "browser-chat-telemetry";

        const created = yield* cli.run(
          "create",
          name,
          "--root",
          cli.workdir,
          "--runtime",
          "bun",
          "--target",
          "client-react/react:client-react-chat-telemetry",
          "--target",
          "client-foldkit/foldkit:client-foldkit-chat-telemetry",
          "--target",
          "server/:server-chat-rpc",
          "--telemetry",
          "metrics",
          "--telemetry",
          "traces",
          "--telemetry",
          "logs",
          "--yes",
          "--no-git",
        );

        assert.equal(created.exitCode, 0, created.stdout + created.stderr);

        const fixture = yield* fs.readFileString(
          new URL("./fixtures/browser-chat-telemetry.ts.txt", import.meta.url)
            .pathname,
        );

        yield* cli.withinProject(name, function* (project) {
          yield* project.expectFileExists("apps/server-api/src/rpc/Chat.ts");
          yield* project.expectLintPasses();
          yield* project.expectTypeCheckPasses();
          yield* project.writeFile("browser-chat-telemetry.ts", fixture);
          yield* project.expectCommandSucceeds(
            "observe generated browser chat streams",
            "bun",
            "browser-chat-telemetry.ts",
          );
        });
      }).pipe(Effect.provide(NodeServices.layer)),
    { timeout: 120_000 },
  );

  it.effect(
    "adds metrics-only Presence to browser chat and repairs an overflowing subscription",
    () =>
      Effect.gen(function* () {
        const cli = yield* CLI;
        const fs = yield* FileSystem.FileSystem;
        const name = "browser-presence-metrics";

        yield* cli.run(
          "create",
          name,
          "--root",
          cli.workdir,
          "--target",
          "client-react/web:client-react-chat-telemetry",
          "--telemetry",
          "metrics",
          "--yes",
          "--no-git",
        );
        yield* cli.expectExitCode(0);

        yield* cli.run(
          "add",
          "--root",
          `${cli.workdir}/${name}`,
          "--target",
          "client-react/web:client-react-ws-presence-telemetry",
          "--target",
          "server/:server-ws-presence",
          "--yes",
        );
        yield* cli.expectExitCode(0);

        const fixture = yield* fs.readFileString(
          new URL("./fixtures/presence-overflow.ts.txt", import.meta.url)
            .pathname,
        );

        yield* cli.withinProject(name, function* (project) {
          const manifest = "packages/observability/package.json";

          yield* project.expectFileContaining(manifest, '"./internal/*": null');
          yield* project.expectFileContaining(
            manifest,
            '"./Chat": "./src/Chat.ts"',
          );
          yield* project.expectFileContaining(
            manifest,
            '"./Presence": "./src/Presence.ts"',
          );
          yield* project.expectTypeCheckPasses();
          yield* project.writeFile("presence-overflow.ts", fixture);
          yield* project.expectCommandSucceeds(
            "recover presence after subscriber overflow",
            "bun",
            "presence-overflow.ts",
          );
        });
      }).pipe(Effect.provide(NodeServices.layer)),
    { timeout: 120_000 },
  );

  it.effect(
    "records turn outcomes, model usage, tool results, and chat capacity",
    () =>
      Effect.gen(function* () {
        const cli = yield* CLI;
        const fs = yield* FileSystem.FileSystem;
        const name = "chat-telemetry";

        const created = yield* cli.run(
          "create",
          name,
          "--root",
          cli.workdir,
          "--runtime",
          "bun",
          "--target",
          "server/chat:server-chat-rpc",
          "--target",
          "package-ai/ai:package-ai-toolkit-memory,package-ai-toolkit-plan",
          "--telemetry",
          "metrics",
          "--telemetry",
          "traces",
          "--telemetry",
          "logs",
          "--yes",
          "--no-git",
        );

        assert.equal(created.exitCode, 0, created.stdout + created.stderr);

        const fixture = yield* fs.readFileString(
          new URL("./fixtures/chat-telemetry.ts.txt", import.meta.url).pathname,
        );

        yield* cli.withinProject(name, function* (project) {
          yield* project.expectTypeCheckPasses();
          yield* project.writeFile("chat-telemetry.ts", fixture);
          yield* project.expectCommandSucceeds(
            "observe generated AI chat",
            "bun",
            "chat-telemetry.ts",
          );
        });
      }).pipe(Effect.provide(NodeServices.layer)),
    { timeout: 120_000 },
  );

  it.effect(
    "counts completed provider rounds in traces-only chat when a tool is cancelled",
    () =>
      Effect.gen(function* () {
        const cli = yield* CLI;
        const fs = yield* FileSystem.FileSystem;
        const name = "chat-traces-only";

        const created = yield* cli.run(
          "create",
          name,
          "--root",
          cli.workdir,
          "--runtime",
          "bun",
          "--target",
          "server/chat:server-chat-rpc",
          "--telemetry",
          "traces",
          "--yes",
          "--no-git",
        );

        assert.equal(created.exitCode, 0, created.stdout + created.stderr);

        const fixture = yield* fs.readFileString(
          new URL("./fixtures/chat-telemetry.ts.txt", import.meta.url).pathname,
        );

        yield* cli.withinProject(name, function* (project) {
          yield* project.expectTypeCheckPasses();
          yield* project.writeFile("chat-telemetry.ts", fixture);
          yield* project.expectCommandSucceeds(
            "observe the completed provider round on the cancelled span",
            "bun",
            "chat-telemetry.ts",
            "--traces-only",
          );
        });
      }).pipe(Effect.provide(NodeServices.layer)),
    { timeout: 120_000 },
  );

  it.effect(
    "should report the round limit in ask and Foldkit when a model keeps calling tools",
    () =>
      Effect.gen(function* () {
        const cli = yield* CLI;

        const created = yield* cli.run(
          "create",
          "chat-stream",
          ...labsCatalogArgs,
          "--root",
          cli.workdir,
          "--target",
          "package-ai/ai:package-ai-chat-service,package-ai-toolkit-memory,package-ai-toolkit-plan,package-ai-chat-toolkit-datetime,package-ai-toolkit-webfetch",
          "--target",
          "server/:server-chat-runtime-managed",
          "--target",
          "cli/:cli-command-chat-ask",
          "--target",
          "client-foldkit/app:client-foldkit-chat",
          "--yes",
          "--no-git",
        );

        assert.strictEqual(
          created.exitCode,
          0,
          created.stdout + created.stderr,
        );
        const fs = yield* FileSystem.FileSystem;

        const fixture = (name: string) =>
          fs.readFileString(
            new URL(`./fixtures/${name}.ts.txt`, import.meta.url).pathname,
          );

        const [
          stream,
          limitModel,
          sessionModel,
          sessions,
          watchReplay,
          ownerScope,
          webFetchRetries,
        ] = yield* Effect.all([
          fixture("chat-stream"),
          fixture("step-limit-model"),
          fixture("chat-session-model"),
          fixture("chat-sessions"),
          fixture("chat-watch-replay"),
          fixture("chat-owner-scope"),
          fixture("webfetch-retries"),
        ]);

        yield* cli.withinProject("chat-stream", function* (project) {
          yield* project.expectTypeCheckPasses();
          yield* project.writeFile("webfetch-retries.ts", webFetchRetries);
          yield* project.expectCommandSucceeds(
            "Web Fetch Retry-After and retry budget",
            "bun",
            "webfetch-retries.ts",
          );
          const modelPath = "packages/ai/src/LanguageModel.ts";
          yield* project.writeFile(modelPath, limitModel);
          const path = "chat-stream.scenarios.ts";
          yield* project.writeFile(path, stream);
          yield* project.expectCommandSucceeds(
            "chat stream scenarios",
            "bun",
            path,
          );

          const ask = yield* project.exec(
            "bun",
            "apps/cli-app/src/index.ts",
            "ask",
            "continue",
          );

          assert.strictEqual(ask.exitCode, 1, ask.stdout + ask.stderr);
          assert.include(
            ask.stderr,
            "Chat reached its model round limit.",
            ask.stdout + ask.stderr,
          );

          yield* project.writeFile(modelPath, sessionModel);
          yield* project.writeFile("chat-watch-replay.ts", watchReplay);
          yield* project.expectCommandSucceeds(
            "managed chat watch replay",
            "bun",
            "chat-watch-replay.ts",
          );
          yield* project.writeFile("chat-owner-scope.ts", ownerScope);
          yield* project.expectCommandSucceeds(
            "managed chat owner scope cleanup",
            "bun",
            "chat-owner-scope.ts",
          );
          yield* project.writeFile("chat-sessions.ts", sessions);
          yield* project.expectCommandSucceeds(
            "RPC chat sessions",
            "bun",
            "chat-sessions.ts",
          );
        });
      }).pipe(Effect.provide(NodeServices.layer)),
    { timeout: 120_000 },
  );
});
