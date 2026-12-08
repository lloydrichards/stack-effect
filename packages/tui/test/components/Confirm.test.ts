import { stripVTControlCharacters } from "node:util";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { Box } from "effect-boxes";
import { Prompt } from "effect/cli";
import { TestTerminal } from "effect/testing";
import { Confirm } from "../../src/components/Confirm.js";
import { TestLayer } from "../services/TestLayer.js";

describe("Confirm", () => {
  it.effect(
    "submits true when cursor is on Yes (default initial=false toggles to Yes)",
    () =>
      Effect.gen(function* () {
        const prompt = Confirm({ message: "Continue?" });

        // initial=false means cursor starts on "No" (index 1)
        yield* TestTerminal.inputKey("left"); // move to "Yes" (index 0)
        yield* TestTerminal.inputKey("enter");

        const result = yield* Prompt.run(prompt);
        assert.strictEqual(result, true);
      }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("submits false on immediate enter when initial is false", () =>
    Effect.gen(function* () {
      const prompt = Confirm({ message: "Continue?" });

      // initial defaults to false, cursor at index 1 (No)
      yield* TestTerminal.inputKey("enter");

      const result = yield* Prompt.run(prompt);
      assert.strictEqual(result, false);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("scrolls overflowing content and submits the selected choice", () =>
    Effect.gen(function* () {
      const rows = ["Alpha", "Bravo", "Charlie", "Delta", "Echo"];

      const prompt = Confirm({
        message: "Continue?",
        initial: true,
        label: { confirm: "Proceed", deny: "Go back" },
        children: Box.vcat(
          rows.map((row) => Box.text(row)),
          Box.left,
        ),
      });

      yield* TestTerminal.inputKey("down");
      yield* TestTerminal.inputKey("enter");

      const result = yield* Prompt.run(prompt);
      assert.strictEqual(result, true);

      const frames = (yield* TestTerminal.output).map(stripVTControlCharacters);

      const activeFrames = frames.filter(
        (frame) => frame.includes("Proceed") && frame.includes("Go back"),
      );

      assert.deepStrictEqual(
        activeFrames.map((frame) => rows.filter((row) => frame.includes(row))),
        [rows.slice(0, 4), rows.slice(1)],
      );
      assert.isTrue(
        frames.some(
          (frame) =>
            frame.includes("Continue?") &&
            frame.includes("Proceed") &&
            !frame.includes("Go back"),
        ),
      );
    }).pipe(
      Effect.provide(Layer.merge(TestLayer, TestTerminal.layer({ rows: 14 }))),
    ),
  );

  it.effect("shows the preview when stdout has no terminal dimensions", () =>
    Effect.gen(function* () {
      const prompt = Confirm({
        message: "Apply changes?",
        children: Box.text(
          "Create package.json\nCreate tsconfig.json\nCreate src/index.ts\nModify stack.effect.json",
        ),
      });

      yield* TestTerminal.inputKey("enter");
      yield* Prompt.run(prompt);

      const [initialFrame] = yield* TestTerminal.output;
      assert.isDefined(initialFrame);
      assert.include(
        stripVTControlCharacters(initialFrame),
        "Modify stack.effect.json",
      );
    }).pipe(
      Effect.provide(
        Layer.merge(TestLayer, TestTerminal.layer({ columns: 0, rows: 0 })),
      ),
    ),
  );

  it.effect("submits false on escape regardless of cursor position", () =>
    Effect.gen(function* () {
      const prompt = Confirm({ message: "Continue?", initial: true });

      yield* TestTerminal.inputKey("escape");

      const result = yield* Prompt.run(prompt);
      assert.strictEqual(result, false);

      const frame = (yield* TestTerminal.output).find((line) =>
        line.includes("✔"),
      );

      assert.isDefined(frame);
      assert.include(stripVTControlCharacters(frame), "✔ Continue? No");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect(
    "shows the ends of long paths when scrolling a narrow preview",
    () =>
      Effect.gen(function* () {
        const prompt = Confirm({
          message: "Apply changes?",
          children: Box.text(
            "Create apps/server/src/routes/health.ts\nModify stack.effect.json",
          ),
        });

        yield* TestTerminal.inputKey("down");
        yield* TestTerminal.inputKey("enter");
        yield* Prompt.run(prompt);

        const frames = (yield* TestTerminal.output).map(
          stripVTControlCharacters,
        );

        assert.isTrue(
          frames.some(
            (frame) =>
              frame.includes("Create apps/server/src") &&
              frame.includes("/routes/health.ts"),
          ),
        );
      }).pipe(
        Effect.provide(
          Layer.merge(TestLayer, TestTerminal.layer({ columns: 32, rows: 14 })),
        ),
      ),
  );

  it.effect("tab toggles between choices", () =>
    Effect.gen(function* () {
      const prompt = Confirm({ message: "Continue?", initial: true });

      // initial=true -> cursor at 0 (Yes), tab moves to 1 (No)
      yield* TestTerminal.inputKey("tab");
      yield* TestTerminal.inputKey("enter");

      const result = yield* Prompt.run(prompt);
      assert.strictEqual(result, false);
    }).pipe(Effect.provide(TestLayer)),
  );
});
