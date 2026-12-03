import * as Array from "effect/Array";
import type * as Cause from "effect/Cause";
import * as Console from "effect/Console";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import type * as Scope from "effect/Scope";
import * as Terminal from "effect/Terminal";

// =============================================================================
// Models
// =============================================================================

export type MockTerminal = {
  readonly inputText: (text: string) => Effect.Effect<void>;
  readonly inputKey: (
    key: string,
    modifiers?: Partial<MockTerminal.Modifiers>,
  ) => Effect.Effect<void>;
  /** Ends input after the keys already sent, so a prompt still waiting fails with QuitError. */
  readonly endInput: Effect.Effect<void>;
} & Terminal.Terminal;

export declare namespace MockTerminal {
  export type Modifiers = {
    readonly ctrl: boolean;
    readonly meta: boolean;
    readonly shift: boolean;
  };
}

// =============================================================================
// Service
// =============================================================================

export const MockTerminal = Context.Service<Terminal.Terminal, MockTerminal>()(
  Terminal.Terminal.key,
);

// =============================================================================
// Constructors
// =============================================================================

export const make = Effect.gen(function* () {
  const queue = yield* Effect.acquireRelease(
    Queue.make<Terminal.UserInput, Cause.Done>(),
    (queue) => Queue.shutdown(queue),
  );

  const inputText: MockTerminal["inputText"] = (text: string) => {
    const inputs = Array.map(text.split(""), (key) => toUserInput(key));

    return Queue.offerAll(queue, inputs).pipe(Effect.asVoid);
  };

  const inputKey: MockTerminal["inputKey"] = (
    key: string,
    modifiers?: Partial<MockTerminal.Modifiers>,
  ) => {
    const input = toUserInput(key, modifiers);

    return shouldQuit(input)
      ? Queue.end(queue)
      : Queue.offer(queue, input).pipe(Effect.asVoid);
  };

  const endInput: MockTerminal["endInput"] = Queue.end(queue).pipe(
    Effect.asVoid,
  );

  const display: MockTerminal["display"] = (input) => Console.log(input);

  const readInput: MockTerminal["readInput"] = Effect.succeed(
    Queue.asDequeue(queue),
  );

  const terminal = Terminal.make({
    size: Effect.gen(function* () {
      const sizes = yield* Queue.make<Terminal.Size, Cause.Done>();
      yield* Queue.offer(sizes, { columns: 80, rows: 24 });
      yield* Effect.addFinalizer(() => Queue.shutdown(sizes));

      return Queue.asDequeue(sizes);
    }),
    columns: Effect.succeed(80),
    rows: Effect.succeed(24),
    display,
    readInput,
    readLine: Effect.succeed(""),
  });

  return Object.assign(terminal, {
    inputKey,
    inputText,
    endInput,
  });
});

// =============================================================================
// Layer
// =============================================================================

export const layer: Layer.Layer<Terminal.Terminal> = Layer.effect(
  MockTerminal,
  make,
);

// =============================================================================
// Accessors
// =============================================================================

export const columns: Effect.Effect<number, never, Terminal.Terminal> =
  Effect.flatMap(MockTerminal, (terminal) => terminal.columns);

export const readInput: Effect.Effect<
  Queue.Dequeue<Terminal.UserInput, Cause.Done>,
  never,
  Terminal.Terminal | Scope.Scope
> = Effect.flatMap(MockTerminal, (terminal) => terminal.readInput);

export const readLine: Effect.Effect<
  string,
  Terminal.QuitError,
  Terminal.Terminal
> = Effect.flatMap(MockTerminal, (terminal) => terminal.readLine);

export const inputKey = (
  key: string,
  modifiers?: Partial<MockTerminal.Modifiers>,
): Effect.Effect<void, never, Terminal.Terminal> =>
  Effect.flatMap(MockTerminal, (terminal) => terminal.inputKey(key, modifiers));

/**
 * Ends input after the scripted keys. Run it before `Prompt.run` so a prompt
 * that ignores its keys fails immediately instead of waiting for more input.
 */
export const endInput: Effect.Effect<void, never, Terminal.Terminal> =
  Effect.flatMap(MockTerminal, (terminal) => terminal.endInput);

export const inputText = (
  text: string,
): Effect.Effect<void, never, Terminal.Terminal> =>
  Effect.flatMap(MockTerminal, (terminal) => terminal.inputText(text));

// =============================================================================
// Utilities
// =============================================================================

const shouldQuit = (input: Terminal.UserInput) =>
  input.key.ctrl && (input.key.name === "c" || input.key.name === "d");

const toUserInput = (
  key: string,
  modifiers: Partial<MockTerminal.Modifiers> = {},
): Terminal.UserInput => {
  const { ctrl = false, meta = false, shift = false } = modifiers;

  return {
    input: Option.some(key),
    key: { name: key, ctrl, meta, shift },
  };
};
