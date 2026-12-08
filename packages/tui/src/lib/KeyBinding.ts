import type { Terminal } from "effect";
import { Effect, Match, Schema } from "effect";

// Absent flags default on decode as well as construction, so bindings written
// as plain data keep the same defaults as `new KeyBinding`.
const flag = (defaultValue: boolean) =>
  Schema.Boolean.pipe(
    Schema.withDecodingDefaultKey(Effect.succeed(defaultValue)),
    Schema.withConstructorDefault(Effect.succeed(defaultValue)),
  );

export class KeyBinding extends Schema.Class<
  KeyBinding,
  { readonly brand: unique symbol }
>("KeyBinding")({
  keys: Schema.Array(Schema.String),
  label: Schema.String,
  action: Schema.String,
  enabled: flag(true),
  ctrl: flag(false),
  meta: flag(false),
  shift: flag(false),
}) {
  /**
   * Returns true when the user input satisfies this binding's key names and
   * modifier requirements. The `enabled` flag only affects hint visibility,
   * not matching.
   */
  matches(input: Terminal.UserInput): boolean {
    const { name, ctrl, meta, shift } = input.key;

    return (
      // Browser terminals can submit Space as committed text.
      (this.keys.includes(name) ||
        (name === " " && this.keys.includes("space"))) &&
      this.ctrl === ctrl &&
      this.meta === meta &&
      this.shift === shift
    );
  }
}

/** A record of named KeyBindings for a component. */
export type KeyMap = Record<string, KeyBinding>;

/**
 * Match combinator that tests a `Terminal.UserInput` against a `KeyBinding`.
 *
 * Use inside `Match.value(input).pipe(...)` where `input` is `Terminal.UserInput`:
 *
 * ```ts
 * Match.value(input).pipe(
 *   whenBinding(SelectKeys.Down, () => Action.NextFrame({ state: next })),
 *   whenBinding(SelectKeys.Submit, () => Action.Submit({ value })),
 *   Match.orElse(() => Action.NextFrame({ state })),
 * );
 * ```
 */
export const whenBinding = <Ret>(
  binding: KeyBinding,
  f: (input: Terminal.UserInput) => Ret,
) =>
  Match.when<
    Terminal.UserInput,
    (input: Terminal.UserInput) => boolean,
    unknown,
    [],
    (input: Terminal.UserInput) => Ret
  >((input) => binding.matches(input), f);
