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
