import { stripVTControlCharacters } from "node:util";
import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Prompt } from "effect/cli";
import { TestConsole } from "effect/testing";
import { HorizontalSelect } from "../../src/components/HorizontalSelect.js";
import * as MockTerminal from "../services/MockTerminal.js";
import { TestLayer } from "../services/TestLayer.js";

describe("HorizontalSelect", () => {
  const choices = [
    { title: "Client", value: "client" as const },
    { title: "Server", value: "server" as const },
    { title: "Package", value: "package" as const },
  ];

  it.effect("submits first choice on immediate enter", () =>
    Effect.gen(function* () {
      const prompt = HorizontalSelect({ message: "Target", choices });

      yield* MockTerminal.inputKey("enter");

      yield* MockTerminal.endInput;

      const result = yield* Prompt.run(prompt);
      assert.strictEqual(result, "client");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("navigates right and submits", () =>
    Effect.gen(function* () {
      const prompt = HorizontalSelect({ message: "Target", choices });

      yield* MockTerminal.inputKey("right");
      yield* MockTerminal.inputKey("enter");

      yield* MockTerminal.endInput;

      const result = yield* Prompt.run(prompt);
      assert.strictEqual(result, "server");

      const frames = (yield* TestConsole.logLines).map((line) =>
        stripVTControlCharacters(String(line)),
      );

      assert.isTrue(
        frames.some((frame) =>
          ["Target", "Client", "Server", "Package"].every((label) =>
            frame.includes(label),
          ),
        ),
      );
      assert.isTrue(
        frames.some(
          (frame) =>
            frame.includes("Target") &&
            frame.includes("Server") &&
            !frame.includes("Client") &&
            !frame.includes("Package"),
        ),
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("navigates left wraps around", () =>
    Effect.gen(function* () {
      const prompt = HorizontalSelect({ message: "Target", choices });

      yield* MockTerminal.inputKey("left"); // wraps to last
      yield* MockTerminal.inputKey("enter");

      yield* MockTerminal.endInput;

      const result = yield* Prompt.run(prompt);
      assert.strictEqual(result, "package");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("renders choices in order across wrapped rows", () =>
    Effect.gen(function* () {
      const [first, second, third] = [
        "Client".padEnd(28, "-"),
        "Server".padEnd(28, "-"),
        "Package".padEnd(28, "-"),
      ] as const;

      const prompt = HorizontalSelect({
        message: "Target",
        choices: [first, second, third].map((title) => ({
          title,
          value: title,
        })),
      });

      yield* MockTerminal.inputKey("enter");
      yield* MockTerminal.endInput;
      yield* Prompt.run(prompt);

      const frame = (yield* TestConsole.logLines)
        .map((line) => stripVTControlCharacters(String(line)))
        .find(
          (line) =>
            line.includes(first) &&
            line.includes(second) &&
            line.includes(third),
        );

      assert.isDefined(frame);
      const rows = frame.split("\n");

      const firstRow = rows.findIndex(
        (row) =>
          row.includes(first) &&
          row.includes(second) &&
          row.indexOf(first) < row.indexOf(second),
      );

      const secondRow = rows.findIndex((row) => row.includes(third));
      assert.isAtLeast(firstRow, 0);
      assert.isAbove(secondRow, firstRow);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("escape submits first choice", () =>
    Effect.gen(function* () {
      const prompt = HorizontalSelect({ message: "Target", choices });

      yield* MockTerminal.inputKey("right");
      yield* MockTerminal.inputKey("right");
      yield* MockTerminal.inputKey("escape");

      yield* MockTerminal.endInput;

      const result = yield* Prompt.run(prompt);
      assert.strictEqual(result, "client");
    }).pipe(Effect.provide(TestLayer)),
  );
});
