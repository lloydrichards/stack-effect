import { stripVTControlCharacters } from "node:util";
import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Prompt } from "effect/cli";
import { TestTerminal } from "effect/testing";
import { TextInput } from "../../src/components/TextInput.js";
import { TestLayer } from "../services/TestLayer.js";

describe("TextInput", () => {
  it.effect("submits typed text", () =>
    Effect.gen(function* () {
      const prompt = TextInput({ message: "Name" });

      yield* TestTerminal.inputText("he");
      yield* TestTerminal.inputKey("x", { ctrl: true });
      yield* TestTerminal.inputKey("y", { meta: true });
      yield* TestTerminal.inputText("llo world");
      yield* TestTerminal.inputKey("enter");

      const result = yield* Prompt.run(prompt);
      assert.strictEqual(result, "hello world");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("submits default value when no input given", () =>
    Effect.gen(function* () {
      const prompt = TextInput({ message: "Name", default: "world" });

      yield* TestTerminal.inputKey("enter");

      const result = yield* Prompt.run(prompt);
      assert.strictEqual(result, "world");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("submits the validated default value on escape", () =>
    Effect.gen(function* () {
      const prompt = TextInput({
        message: "Name",
        default: "fallback",
        validate: (v) => Effect.succeed(v.toUpperCase()),
      });

      yield* TestTerminal.inputText("ignored");
      yield* TestTerminal.inputKey("escape");

      const result = yield* Prompt.run(prompt);
      assert.strictEqual(result, "FALLBACK");

      const frames = (yield* TestTerminal.output).map(stripVTControlCharacters);

      assert.isTrue(frames.some((frame) => frame.includes("✔ Name FALLBACK")));
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect(
    "escape at a required prompt shows the validation error before quitting",
    () =>
      Effect.gen(function* () {
        const prompt = TextInput({
          message: "Name",
          validate: (v) =>
            v.length > 0 ? Effect.succeed(v) : Effect.fail("Name is required"),
        });

        yield* TestTerminal.inputText("xyz");
        yield* TestTerminal.inputKey("escape");

        const error = yield* Effect.flip(Prompt.run(prompt));
        assert.strictEqual(error._tag, "QuitError");

        const frames = (yield* TestTerminal.output).map(
          stripVTControlCharacters,
        );

        const rejected = frames.find((frame) =>
          frame.includes("Name is required"),
        );

        assert.isDefined(rejected);
        assert.notInclude(rejected, "xyz");
      }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("quits when scripted input runs out before submission", () =>
    Effect.gen(function* () {
      const prompt = TextInput({ message: "Name" });
      yield* TestTerminal.inputText("unfinished");

      const error = yield* Effect.flip(Prompt.run(prompt));
      assert.strictEqual(error._tag, "QuitError");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("handles backspace correctly", () =>
    Effect.gen(function* () {
      const prompt = TextInput({ message: "Name" });

      yield* TestTerminal.inputText("hexlox");
      yield* TestTerminal.inputKey("backspace");
      yield* TestTerminal.inputKey("left");
      yield* TestTerminal.inputKey("left");
      yield* TestTerminal.inputKey("backspace");
      yield* TestTerminal.inputText("l");
      yield* TestTerminal.inputKey("enter");

      const result = yield* Prompt.run(prompt);
      assert.strictEqual(result, "hello");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("cursor navigation with left/right", () =>
    Effect.gen(function* () {
      const prompt = TextInput({ message: "Name" });

      yield* TestTerminal.inputText("abde");
      yield* TestTerminal.inputKey("left");
      yield* TestTerminal.inputKey("left");
      yield* TestTerminal.inputKey("left");
      yield* TestTerminal.inputKey("right");
      yield* TestTerminal.inputText("c");
      yield* TestTerminal.inputKey("enter");

      const result = yield* Prompt.run(prompt);
      assert.strictEqual(result, "abcde");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("home and end keys", () =>
    Effect.gen(function* () {
      const prompt = TextInput({ message: "Name" });

      yield* TestTerminal.inputText("bc");
      yield* TestTerminal.inputKey("home");
      yield* TestTerminal.inputText("a");
      yield* TestTerminal.inputKey("end");
      yield* TestTerminal.inputText("d");
      yield* TestTerminal.inputKey("enter");

      const result = yield* Prompt.run(prompt);
      assert.strictEqual(result, "abcd");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("validate rejects and shows error, then resubmit succeeds", () =>
    Effect.gen(function* () {
      const prompt = TextInput({
        message: "Name",
        validate: (v) =>
          v.length >= 3 ? Effect.succeed(v) : Effect.fail("Too short"),
      });

      yield* TestTerminal.inputText("ab");
      yield* TestTerminal.inputKey("enter"); // rejected
      yield* TestTerminal.inputText("c");
      yield* TestTerminal.inputKey("enter"); // accepted

      const result = yield* Prompt.run(prompt);
      assert.strictEqual(result, "abc");

      const frames = (yield* TestTerminal.output).map(stripVTControlCharacters);

      const rejected = frames.findIndex((frame) => frame.includes("Too short"));
      assert.isAtLeast(rejected, 0);

      const corrected = frames
        .slice(rejected + 1)
        .find((frame) => frame.includes("abc") && /enter\s+submit/.test(frame));

      assert.isDefined(corrected);
      assert.notInclude(corrected, "Too short");
    }).pipe(Effect.provide(TestLayer)),
  );
});
