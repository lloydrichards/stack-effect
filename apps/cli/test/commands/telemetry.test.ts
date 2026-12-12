import { assert, describe, it } from "@effect/vitest";
import { Effect, FileSystem } from "effect";
import { TestTerminal } from "effect/testing";
import {
  catalogSourcesFixture,
  withNodeServices,
} from "../fixtures/catalogSources";

describe("telemetry selection", () => {
  it.effect(
    "saves the selected signal and writes the Local Grafana guide from interactive init",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const cli = yield* catalogSourcesFixture;

          const keys = [
            // Keep the four tool choices. Select the development extras, including Local Grafana.
            "enter",
            "enter",
            "enter",
            "enter",
            "a",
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
          const fs = yield* FileSystem.FileSystem;

          const guide = yield* fs.readFileString(
            `${cli.directory}/signals/.docs/development/telemetry.md`,
          );

          assert.include(guide, "bun run telemetry:up");
          assert.include(guide, "bun run telemetry:down");
          assert.notInclude(guide, "DEVTOOLS_URL");

          const index = yield* fs.readFileString(
            `${cli.directory}/signals/.docs/README.md`,
          );

          assert.match(index, /\]\((?:\.\/)?development\/telemetry\.md\)/u);
          assert.notInclude(index, "database.md");
        }),
      ),
    30_000,
  );

  for (const command of ["init", "create"]) {
    it.effect(
      `${command} saves repeatable signal flags and writes their guide without Grafana`,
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
            const fs = yield* FileSystem.FileSystem;
            const root = `${cli.directory}/signals`;

            const guide = yield* fs.readFileString(
              `${root}/.docs/development/telemetry.md`,
            );

            assert.include(guide, "## Export and verify telemetry");
            assert.include(guide, "## Logs");
            assert.include(guide, "## Traces");
            assert.notInclude(guide, "## Metrics");
            assert.isFalse(
              yield* fs.exists(
                `${root}/tools/telemetry/compose.telemetry.yaml`,
              ),
            );
          }),
        ),
      30_000,
    );
  }
});
