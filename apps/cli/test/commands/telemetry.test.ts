import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestTerminal } from "effect/testing";
import {
  catalogSourcesFixture,
  withNodeServices,
} from "../fixtures/catalogSources";

describe("telemetry selection", () => {
  it.effect(
    "saves a signal chosen in interactive init",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const cli = yield* catalogSourcesFixture;

          const keys = [
            // Keep the four tool choices and skip optional development extras.
            "enter",
            "enter",
            "enter",
            "enter",
            "enter",
            // Traces is first. Select Metrics and accept the setup and write prompts.
            "down",
            "space",
            "enter",
            "enter",
            "enter",
            "enter",
            "enter",
          ];

          yield* cli.run(
            [
              "init",
              "signals",
              "--root",
              cli.directory,
              "--runtime",
              "bun",
              "--typescript",
              "7",
              "--no-git",
            ],
            {
              input: Effect.forEach(keys, (key) => TestTerminal.inputKey(key), {
                discard: true,
              }),
            },
          );
          assert.deepStrictEqual(
            (yield* cli.readConfig("signals"))["telemetry"],
            {
              traces: false,
              metrics: true,
              logs: false,
            },
          );
        }),
      ),
    30_000,
  );
  it.effect(
    "lists only the selected exporter target in an all-off setup",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const cli = yield* catalogSourcesFixture;

          const { stdout } = yield* cli.run([
            "create",
            "two-servers",
            "--root",
            cli.directory,
            "--dry-run",
            "--yes",
            "--target",
            "server/api:server-telemetry-otlp",
            "--target",
            "server/jobs:server-http-api",
            "--target",
            "workspace/root:workspace-telemetry-lgtm,workspace-grafana-mcp",
          ]);

          const summary = stdout.find((line) =>
            line.startsWith("OTLP exporter targets:"),
          );

          assert.include(summary, "server/api");
          assert.include(summary, "inactive");
          assert.notInclude(summary, "server/jobs");
        }),
      ),
    30_000,
  );

  it.effect(
    "add preserves a startup Layer and asks for review when a server Layer can replace the tracer",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const cli = yield* catalogSourcesFixture;
          yield* cli.run([
            "create",
            "existing",
            "--root",
            cli.directory,
            "--runtime",
            "bun",
            "--target",
            "server/api:server-http-api",
            "--telemetry",
            "traces",
            "--yes",
            "--no-git",
          ]);
          const root = cli.path.join(cli.directory, "existing");
          const entry = cli.path.join(root, "apps/api/src/index.ts");
          const stock = yield* cli.fs.readFileString(entry);

          const server = "BunHttpServer.layerConfig(ServerConfig)";
          assert.include(stock, server);

          const startup = stock
            .replace(
              "const ServerLayers =",
              'const Startup = Layer.effectDiscard(Effect.logInfo("Server ready"));\nconst ServerLayers =',
            )
            .replace(server, server + ", Startup");

          const add = [
            "add",
            "--root",
            root,
            "--target",
            "server/api:server-telemetry-otlp",
            "--yes",
          ];

          yield* cli.fs.writeFileString(entry, startup);
          yield* cli.run(add);
          const withStartup = yield* cli.fs.readFileString(entry);
          assert.include(withStartup, server + ", Startup");
          assert.include(withStartup, "Effect.provide(TelemetryLayer)");

          const custom =
            'import * as Tracer from "effect/Tracer";\n' +
            stock
              .replace(
                "const ServerLayers =",
                "const CustomTracer = Layer.succeed(Tracer.Tracer, Tracer.nativeTracer);\nconst ServerLayers =",
              )
              .replace(server, server + ", CustomTracer");

          yield* cli.fs.writeFileString(entry, custom);
          const review = yield* cli.run(add);
          assert.include(
            review.stdout.join("\n"),
            "compose the existing tracer with the OTLP tracer",
          );
          assert.strictEqual(yield* cli.fs.readFileString(entry), custom);

          const config = yield* cli.readConfig("existing");
          yield* cli.fs.writeFileString(
            cli.path.join(root, "stack.effect.json"),
            JSON.stringify({
              ...config,
              telemetry: { logs: true, metrics: true },
            }),
          );
          yield* cli.run(add);
          const wired = yield* cli.fs.readFileString(entry);
          assert.include(wired, "CustomTracer");
          assert.include(wired, "Effect.provide(TelemetryLayer)");
        }),
      ),
    30_000,
  );

  for (const command of ["init", "create"]) {
    it.effect(
      `${command} saves repeatable signal flags`,
      () =>
        withNodeServices(
          Effect.gen(function* () {
            const cli = yield* catalogSourcesFixture;
            yield* cli.run([
              command,
              "signals",
              ...(command === "create"
                ? ["--target", "server/api:server-http-api"]
                : []),
              "--root",
              cli.directory,
              "--yes",
              "--no-git",
              "--telemetry",
              "logs",
              "--telemetry",
              "traces",
              "--telemetry",
              "logs",
            ]);
            assert.deepStrictEqual(
              (yield* cli.readConfig("signals"))["telemetry"],
              {
                traces: true,
                metrics: false,
                logs: true,
              },
            );
          }),
        ),
      30_000,
    );
  }
});
