import { stripVTControlCharacters } from "node:util";
import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Prompt } from "effect/cli";
import { TestConsole } from "effect/testing";
import { TextInput } from "../../src/components/TextInput.js";
import * as MockTerminal from "../services/MockTerminal.js";
import { TestLayer } from "../services/TestLayer.js";

describe("TextInput", () => {
  it.effect("submits typed text", () =>
    Effect.gen(function* () {
      const prompt = TextInput({ message: "Name" });

      yield* MockTerminal.inputText("he");
      yield* MockTerminal.inputKey("x", { ctrl: true });
      yield* MockTerminal.inputKey("y", { meta: true });
      yield* MockTerminal.inputText("llo");
      yield* MockTerminal.inputKey("enter");

      yield* MockTerminal.endInput;

      const result = yield* Prompt.run(prompt);
      assert.strictEqual(result, "hello");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("submits default value when no input given", () =>
    Effect.gen(function* () {
      const prompt = TextInput({ message: "Name", default: "world" });

      yield* MockTerminal.inputKey("enter");

      yield* MockTerminal.endInput;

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

      yield* MockTerminal.inputText("ignored");
      yield* MockTerminal.inputKey("escape");

      yield* MockTerminal.endInput;

      const result = yield* Prompt.run(prompt);
      assert.strictEqual(result, "FALLBACK");

      const frames = (yield* TestConsole.logLines).map((line) =>
        stripVTControlCharacters(String(line)),
      );

      assert.isTrue(frames.some((frame) => frame.includes("✔ Name FALLBACK")));
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("escape at a required prompt shows the validation error", () =>
    Effect.gen(function* () {
      const prompt = TextInput({
        message: "Name",
        validate: (v) =>
          v.length > 0 ? Effect.succeed(v) : Effect.fail("Name is required"),
      });

      yield* MockTerminal.inputText("xyz");
      yield* MockTerminal.inputKey("escape"); // rejected, clears the field
      yield* MockTerminal.inputText("abc");
      yield* MockTerminal.inputKey("enter"); // accepted

      yield* MockTerminal.endInput;

      const result = yield* Prompt.run(prompt);
      assert.strictEqual(result, "abc");

      const frames = (yield* TestConsole.logLines).map((line) =>
        stripVTControlCharacters(String(line)),
      );

      const rejected = frames.find((frame) =>
        frame.includes("Name is required"),
      );

      assert.isDefined(rejected);
      assert.notInclude(rejected, "xyz");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("handles backspace correctly", () =>
    Effect.gen(function* () {
      const prompt = TextInput({ message: "Name" });

      yield* MockTerminal.inputText("hexlox");
      yield* MockTerminal.inputKey("backspace");
      yield* MockTerminal.inputKey("left");
      yield* MockTerminal.inputKey("left");
      yield* MockTerminal.inputKey("backspace");
      yield* MockTerminal.inputText("l");
      yield* MockTerminal.inputKey("enter");

      yield* MockTerminal.endInput;

      const result = yield* Prompt.run(prompt);
      assert.strictEqual(result, "hello");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("cursor navigation with left/right", () =>
    Effect.gen(function* () {
      const prompt = TextInput({ message: "Name" });

      yield* MockTerminal.inputText("abde");
      yield* MockTerminal.inputKey("left");
      yield* MockTerminal.inputKey("left");
      yield* MockTerminal.inputKey("left");
      yield* MockTerminal.inputKey("right");
      yield* MockTerminal.inputText("c");
      yield* MockTerminal.inputKey("enter");

      yield* MockTerminal.endInput;

      const result = yield* Prompt.run(prompt);
      assert.strictEqual(result, "abcde");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("home and end keys", () =>
    Effect.gen(function* () {
      const prompt = TextInput({ message: "Name" });

      yield* MockTerminal.inputText("bc");
      yield* MockTerminal.inputKey("home");
      yield* MockTerminal.inputText("a");
      yield* MockTerminal.inputKey("end");
      yield* MockTerminal.inputText("d");
      yield* MockTerminal.inputKey("enter");

      yield* MockTerminal.endInput;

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

      yield* MockTerminal.inputText("ab");
      yield* MockTerminal.inputKey("enter"); // rejected
      yield* MockTerminal.inputText("c");
      yield* MockTerminal.inputKey("enter"); // accepted

      yield* MockTerminal.endInput;

      const result = yield* Prompt.run(prompt);
      assert.strictEqual(result, "abc");

      const frames = (yield* TestConsole.logLines).map((line) =>
        stripVTControlCharacters(String(line)),
      );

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
