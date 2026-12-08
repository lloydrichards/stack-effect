import { assert, describe, it } from "@effect/vitest";
import { Effect, Match, Queue, Schema, Terminal } from "effect";
import { TestTerminal } from "effect/testing";
import { KeyBinding, whenBinding } from "../../src/lib/KeyBinding.js";

const terminalLayer = TestTerminal.layer();

const press = Effect.fnUntraced(function* (
  name: string,
  modifiers?: TestTerminal.TestTerminal.Modifiers,
) {
  yield* TestTerminal.inputKey(name, modifiers);
  const terminal = yield* Terminal.Terminal;
  const input = yield* terminal.readInput;

  return yield* Queue.take(input);
}, Effect.scoped);

describe("KeyBinding", () => {
  describe("matches", () => {
    const binding = new KeyBinding({
      keys: ["enter", "return"],
      label: "enter",
      action: "submit",
    });

    it.effect("matches when key name is in the keys list", () =>
      Effect.gen(function* () {
        assert.isTrue(binding.matches(yield* press("enter")));
        assert.isTrue(binding.matches(yield* press("return")));
      }).pipe(Effect.provide(terminalLayer)),
    );

    it.effect("matches named and literal spaces for the Space binding", () =>
      Effect.gen(function* () {
        const space = new KeyBinding({
          keys: ["space"],
          label: "space",
          action: "toggle",
        });

        const literal = new KeyBinding({
          keys: [" "],
          label: "space",
          action: "toggle",
        });

        assert.isTrue(space.matches(yield* press("space")));
        const input = yield* press(" ");
        assert.isTrue(space.matches(input));
        assert.isTrue(literal.matches(input));
      }).pipe(Effect.provide(terminalLayer)),
    );

    it.effect("does not match when key name is not in the list", () =>
      Effect.gen(function* () {
        assert.isFalse(binding.matches(yield* press("space")));
        assert.isFalse(binding.matches(yield* press("a")));
      }).pipe(Effect.provide(terminalLayer)),
    );

    it.effect("does not match when modifier is required but not pressed", () =>
      Effect.gen(function* () {
        const ctrlBinding = new KeyBinding({
          keys: ["d"],
          label: "ctrl+d",
          action: "submit",
          ctrl: true,
        });

        assert.isFalse(ctrlBinding.matches(yield* press("d")));
        assert.isTrue(ctrlBinding.matches(yield* press("d", { ctrl: true })));

        const modified = new KeyBinding({
          keys: ["d"],
          label: "meta+shift+d",
          action: "submit",
          meta: true,
          shift: true,
        });

        assert.isTrue(
          modified.matches(yield* press("d", { meta: true, shift: true })),
        );
        assert.isFalse(modified.matches(yield* press("d", { meta: true })));
        assert.isFalse(modified.matches(yield* press("d", { shift: true })));
      }).pipe(Effect.provide(terminalLayer)),
    );

    it.effect("does not match when modifier is pressed but not required", () =>
      Effect.gen(function* () {
        assert.isFalse(binding.matches(yield* press("enter", { ctrl: true })));
        assert.isFalse(binding.matches(yield* press("enter", { meta: true })));
        assert.isFalse(binding.matches(yield* press("enter", { shift: true })));
      }).pipe(Effect.provide(terminalLayer)),
    );
  });

  describe("decoding", () => {
    const decode = Schema.decodeUnknownEffect(KeyBinding);

    it.effect("defaults absent flags and matches only unmodified keys", () =>
      Effect.gen(function* () {
        const binding = yield* decode({
          keys: ["enter"],
          label: "Enter",
          action: "submit",
        });

        assert.deepStrictEqual(
          {
            enabled: binding.enabled,
            ctrl: binding.ctrl,
            meta: binding.meta,
            shift: binding.shift,
          },
          { enabled: true, ctrl: false, meta: false, shift: false },
        );
        assert.isTrue(binding.matches(yield* press("enter")));
        assert.isFalse(binding.matches(yield* press("enter", { ctrl: true })));
      }).pipe(Effect.provide(terminalLayer)),
    );

    it.effect("preserves explicit flags", () =>
      Effect.gen(function* () {
        const binding = yield* decode({
          keys: ["enter"],
          label: "Ctrl+Enter",
          action: "submit",
          enabled: false,
          ctrl: true,
          meta: true,
          shift: true,
        });

        assert.deepStrictEqual(
          {
            enabled: binding.enabled,
            ctrl: binding.ctrl,
            meta: binding.meta,
            shift: binding.shift,
          },
          { enabled: false, ctrl: true, meta: true, shift: true },
        );
        assert.isTrue(
          binding.matches(
            yield* press("enter", { ctrl: true, meta: true, shift: true }),
          ),
        );
        assert.isFalse(binding.matches(yield* press("enter")));
      }).pipe(Effect.provide(terminalLayer)),
    );
  });

  describe("whenBinding", () => {
    const down = new KeyBinding({
      keys: ["down", "j"],
      label: "↓",
      action: "down",
    });

    const up = new KeyBinding({ keys: ["up", "k"], label: "↑", action: "up" });

    it.effect("dispatches to the correct branch", () =>
      Effect.gen(function* () {
        const result = Match.value(yield* press("j")).pipe(
          whenBinding(down, () => "went-down"),
          whenBinding(up, () => "went-up"),
          Match.orElse(() => "noop"),
        );

        assert.strictEqual(result, "went-down");
      }).pipe(Effect.provide(terminalLayer)),
    );

    it.effect("falls through to orElse when no binding matches", () =>
      Effect.gen(function* () {
        const result = Match.value(yield* press("x")).pipe(
          whenBinding(down, () => "went-down"),
          whenBinding(up, () => "went-up"),
          Match.orElse(() => "noop"),
        );

        assert.strictEqual(result, "noop");
      }).pipe(Effect.provide(terminalLayer)),
    );
  });
});
