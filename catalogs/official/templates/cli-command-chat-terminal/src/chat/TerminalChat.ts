import {
  type ChatMessage,
  ChatStepLimit,
  ChatStreamPart,
} from "@repo/domain/Chat";
import {
  Array,
  Cause,
  Data,
  Effect,
{{stack:#if telemetryMetrics}}  Exit,
{{stack:/if}}  Match,
{{stack:#if telemetryMetrics}}  Metric,
{{stack:/if}}  Number,
  Option,
  Queue,
  Schema,
  Scope,
  Stream,
  String,
  Terminal,
} from "effect";
import { Prompt } from "effect/cli";
import { Ansi, Box, Cmd, Flex } from "effect-boxes";
import type { TerminalChatDriver } from "./ChatDriver";

const FALLBACK_WIDTH = 80;
const ASSISTANT_RIGHT_MARGIN = 8;
const USER_LEFT_MARGIN = 8;

const Action = Data.taggedEnum<Prompt.ActionDefinition>();

export const TerminalChatEvent = Schema.TaggedUnion({
  StreamPart: { part: ChatStreamPart },
  TurnComplete: {},
  TurnFailed: { message: Schema.String },
});

type TerminalChatEvent = typeof TerminalChatEvent.Type;

const InputAction = Schema.TaggedUnion({
  Submit: {},
  MoveCursor: { cursor: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)) },
  DeleteBackward: {},
  DeleteForward: {},
  InsertText: { text: Schema.String },
  Noop: {},
});

type InputAction = typeof InputAction.Type;

type TerminalChatStreamTurn = TerminalChatDriver["Service"]["streamTurn"];

type TerminalChatState = {
  input: string;
  cursor: number;
  messages: ReadonlyArray<ChatMessage>;
  activeTurn: ActiveTurn | null;
  error: string | null;
};

type ActiveTurn = {
  assistantText: string;
  status: string | null;
};

const clampCursor = (value: number, input: string) =>
  Number.clamp(value, { minimum: 0, maximum: input.length });

const TextContent = (
  content: string,
  alignment: Box.Alignment,
  width: number,
) => Box.para(content, alignment, width);

const isKey = (input: Terminal.UserInput, key: string) =>
  input.key.name === key &&
  !input.key.ctrl &&
  !input.key.meta &&
  !input.key.shift;

const getTerminalInput = (input: {
  input?: Terminal.UserInput;
  event?: Terminal.UserInput;
}): Option.Option<Terminal.UserInput> => {
  const value = input.input ?? input.event;

  return value ? Option.some(value) : Option.none();
};

const moveCursor = (
  state: TerminalChatState,
  cursor: number,
): TerminalChatState => ({
  ...state,
  cursor: clampCursor(cursor, state.input),
  error: null,
});

const withInput = (
  state: TerminalChatState,
  input: string,
  cursor: number,
): TerminalChatState => ({
  ...state,
  input,
  cursor: clampCursor(cursor, input),
  error: null,
});

const next = (state: TerminalChatState) =>
  Effect.succeed(Action.NextFrame({ state }));

const isStreaming = (state: TerminalChatState) => state.activeTurn !== null;

const withActiveTurn = (
  state: TerminalChatState,
  update: (turn: ActiveTurn) => ActiveTurn,
): TerminalChatState => ({
  ...state,
  activeTurn: update(
    state.activeTurn ?? {
      assistantText: "",
      status: null,
    },
  ),
});

const isEnterKey = (input: Terminal.UserInput) =>
  isKey(input, "enter") || isKey(input, "return");

const isPrintableInput = (input: Terminal.UserInput) =>
  Option.getOrElse(input.input, () => "").length === 1 &&
  !input.key.ctrl &&
  !input.key.meta;

const ChatMessageRow = (message: ChatMessage, width: number) =>
  Match.value(message.role).pipe(
    Match.when("user", () =>
      Flex.row(
        [
          Flex.fixed(Box.emptyBox(1, USER_LEFT_MARGIN)),
          Flex.fill((width) =>
            TextContent(message.content, Box.right, Math.max(16, width)).pipe(
              Box.alignHoriz(Box.right, width),
              Box.annotate(Ansi.dim),
            ),
          ),
        ],
        width,
      ),
    ),
    Match.when("assistant", () =>
      Flex.row(
        [
          Flex.fill((width) =>
            TextContent(message.content, Box.left, Math.max(16, width)).pipe(
              Box.moveRight(1),
              Box.annotate(Ansi.white),
            ),
          ),
          Flex.fixed(Box.emptyBox(1, ASSISTANT_RIGHT_MARGIN)),
        ],
        width,
      ),
    ),
    Match.when("system", () => Box.nullBox),
    Match.exhaustive,
  );

const AssistantDraft = (state: TerminalChatState, width: number) =>
  state.activeTurn === null || state.activeTurn.assistantText === ""
    ? Box.nullBox
    : Flex.row(
        [
          Flex.fill((width) =>
            TextContent(
              state.activeTurn?.assistantText ?? "",
              Box.left,
              Math.max(16, width),
            ).pipe(Box.moveRight(1), Box.annotate(Ansi.white)),
          ),
          Flex.fixed(Box.emptyBox(1, ASSISTANT_RIGHT_MARGIN)),
        ],
        width,
      );

const TextInput = (state: TerminalChatState, width: number) => {
  const cursor = clampCursor(state.cursor, state.input);
  const before = String.slice(state.input, 0, cursor);
  const cursorChar = state.input[cursor] ?? " ";
  const after = String.slice(state.input, cursor + 1);

  const prompt = Box.text("> ").pipe(
    Box.annotate(state.error === null ? Ansi.cyan : Ansi.red),
  );

  return Box.hcat(
    [
      prompt,
      Box.text(before).pipe(Box.annotate(Ansi.white)),
      Box.text(cursorChar).pipe(
        Box.annotate(Ansi.combine(Ansi.bgWhite, Ansi.black)),
      ),
      Box.text(after).pipe(Box.annotate(Ansi.white)),
    ],
    Box.left,
  ).pipe(Box.alignHoriz(Box.left, Math.max(1, width - 2)));
};

const ChatHistory = (messages: ReadonlyArray<ChatMessage>, width: number) =>
  Box.vcat(
    Array.map(messages, (message) => ChatMessageRow(message, width)),
    Box.left,
  );

const StatusLine = (message: string | null) =>
  message === null
    ? Box.nullBox
    : Box.text(message).pipe(Box.annotate(Ansi.dim));

const ErrorLine = (message: string | null, width: number) =>
  message === null
    ? Box.nullBox
    : TextContent(`x ${message}`, Box.left, width).pipe(
        Box.moveRight(2),
        Box.annotate(Ansi.red),
      );

const HelpLine = () =>
  Box.text("enter send  /clear clear  /exit exit").pipe(
    Box.moveRight(2),
    Box.annotate(Ansi.dim),
  );

const ChatLayout = (state: TerminalChatState, width: number) =>
  Box.vcat(
    [
      Box.text("Chat").pipe(Box.annotate(Ansi.bold)),
      ChatHistory(state.messages, width),
      AssistantDraft(state, width),
      StatusLine(state.activeTurn?.status ?? null),
      TextInput(state, width).pipe(
        Box.border("rounded", { annotation: Ansi.dim }),
      ),
      ErrorLine(state.error, width),
      HelpLine(),
    ],
    Box.left,
  );

const isReportedError = (part: ChatStreamPart) =>
  ChatStreamPart.guards.error(part) ||
  (ChatStreamPart.guards.finish(part) && part.reason === ChatStepLimit.reason);

const processStreamPart = (
  state: TerminalChatState,
  part: ChatStreamPart,
): TerminalChatState =>
  Match.value(part).pipe(
    Match.tag("text", ({ delta }) => ({
      ...withActiveTurn(state, (turn) => ({
        ...turn,
        assistantText: turn.assistantText + delta,
        status: null,
      })),
    })),
    Match.tag("error", ({ message }) => ({
      ...state,
      error: message,
      activeTurn: state.activeTurn && {
        ...state.activeTurn,
        status: null,
      },
    })),
    Match.when(isReportedError, () => ({
      ...state,
      error: ChatStepLimit.message,
    })),
    Match.tag("tool-start", ({ name }) =>
      withActiveTurn(state, (turn) => ({
        ...turn,
        status: `using ${name}...`,
      })),
    ),
    Match.tag("tool-success", ({ name }) =>
      withActiveTurn(state, (turn) => ({
        ...turn,
        status: `finished ${name}`,
      })),
    ),
    Match.tag("tool-failure", ({ name }) =>
      withActiveTurn(state, (turn) => ({
        ...turn,
        status: `failed ${name}`,
      })),
    ),
    Match.tag("reasoning", "finish", () => state),
    Match.exhaustive,
  );

const completeTurn = (state: TerminalChatState): TerminalChatState => {
  const content = String.trim(state.activeTurn?.assistantText ?? "");

  return {
    ...state,
    messages:
      content === ""
        ? state.messages
        : [...state.messages, { role: "assistant", content }],
    activeTurn: null,
  };
};

{{stack:#if telemetryMetrics}}const terminalTurns = Metric.counter("cli.chat.turns", { incremental: true });
const terminalTurnDuration = Metric.timer("cli.chat.turn.duration");

const terminalTurnOutcome = (
  exit: Exit.Exit<unknown, unknown>,
  reportedError: boolean,
) => {
  if (Exit.isSuccess(exit)) return reportedError ? "reported_error" : "success";
  return Cause.hasInterruptsOnly(exit.cause) ? "interrupted" : "failure";
};

{{stack:/if}}export const startTerminalChatTurn = (
  streamTurn: TerminalChatStreamTurn,
  systemPrompt: string,
  events: Queue.Queue<TerminalChatEvent>,
  state: TerminalChatState,
  submitted: ReadonlyArray<ChatMessage> = [
    { role: "user", content: String.trim(state.input) },
  ],
  inputMessages: ReadonlyArray<ChatMessage> = [],
) => {
  const nextMessages = [...state.messages, ...submitted, ...inputMessages];

  const stream = streamTurn(
    [
      { role: "system", content: systemPrompt },
      ...state.messages,
      ...submitted,
    ],
    {},
    inputMessages,
  );

  return {{stack:#if telemetryMetrics}}Effect.suspend(() => {
    let reportedError = false;
    return {{stack:/if}}stream.pipe(
    Stream.runForEach((part) => {
{{stack:#if telemetryMetrics}}      if (isReportedError(part)) {
        reportedError = true;
      }
{{stack:/if}}      return Queue.offer(events, TerminalChatEvent.cases.StreamPart.make({ part })){{stack:#if telemetryTraces}}.pipe(
        Effect.tap(() =>
          isReportedError(part)
            ? Effect.annotateCurrentSpan("cli.chat.outcome", "reported_error")
            : Effect.void,
        ),
      ){{stack:/if}};
    }),
    Effect.andThen(
      Queue.offer(events, TerminalChatEvent.cases.TurnComplete.make({})),
    ),
{{stack:#if telemetryMetrics}}    Effect.onExit((exit) => Metric.update(Metric.withAttributes(terminalTurns, {
      outcome: terminalTurnOutcome(exit, reportedError),
    }), 1)),
    Effect.trackDuration(terminalTurnDuration),
    );
  }).pipe(
{{stack:/if}}{{stack:#if telemetryTraces}}    Effect.onError((cause) =>
      Effect.annotateCurrentSpan(
        "cli.chat.outcome",
        Cause.hasInterruptsOnly(cause) ? "interrupted" : "failure",
      ),
    ),
    Effect.withSpan("TerminalChat.turn", {
      attributes: { "cli.chat.outcome": "success" },
    }),
{{stack:/if}}    Effect.catchCause((cause) =>
      Queue.offer(
        events,
        TerminalChatEvent.cases.TurnFailed.make({
          message: Cause.pretty(cause),
        }),
      ),
    ),
    Effect.forkScoped({ startImmediately: true }),
    Effect.as({
      ...state,
      input: "",
      cursor: 0,
      messages: nextMessages,
      activeTurn: {
        assistantText: "",
        status: "thinking...",
      },
      error: null,
    }),
  );
};

const handleSubmit = (
  streamTurn: TerminalChatStreamTurn,
  systemPrompt: string,
  events: Queue.Queue<TerminalChatEvent>,
  state: TerminalChatState,
) => {
  const input = String.trim(state.input);

  if (input === "/exit")
    return Effect.succeed(Action.Submit({ value: void 0 }));

  if (isStreaming(state)) return Effect.succeed(Action.Beep());

  if (String.isEmpty(input)) return Effect.succeed(Action.Beep());

  if (input === "/clear") return next({ ...state, messages: [], error: null });

  return Effect.gen(function* () {
    const nextState = yield* startTerminalChatTurn(
      streamTurn,
      systemPrompt,
      events,
      state,
    );

    return Action.NextFrame({ state: nextState });
  });
};

const toInputAction = (
  input: Terminal.UserInput,
  state: TerminalChatState,
): InputAction =>
  Match.value(input).pipe(
    Match.when(isEnterKey, () => InputAction.cases.Submit.make({})),
    Match.when(
      (input) => isKey(input, "left"),
      () =>
        InputAction.cases.MoveCursor.make({
          cursor: clampCursor(state.cursor - 1, state.input),
        }),
    ),
    Match.when(
      (input) => isKey(input, "right"),
      () => InputAction.cases.MoveCursor.make({ cursor: state.cursor + 1 }),
    ),
    Match.when(
      (input) => isKey(input, "home"),
      () => InputAction.cases.MoveCursor.make({ cursor: 0 }),
    ),
    Match.when(
      (input) => isKey(input, "end"),
      () => InputAction.cases.MoveCursor.make({ cursor: state.input.length }),
    ),
    Match.when(
      (input) => isKey(input, "backspace"),
      () => InputAction.cases.DeleteBackward.make({}),
    ),
    Match.when(
      (input) => isKey(input, "delete"),
      () => InputAction.cases.DeleteForward.make({}),
    ),
    Match.when(isPrintableInput, (input) =>
      InputAction.cases.InsertText.make({
        text: Option.getOrElse(input.input, () => ""),
      }),
    ),
    // Terminal input is open-ended; keys without a binding do nothing.
    Match.orElse(() => InputAction.cases.Noop.make({})),
  );

const applyInputAction = (
  streamTurn: TerminalChatStreamTurn,
  systemPrompt: string,
  events: Queue.Queue<TerminalChatEvent>,
  state: TerminalChatState,
) =>
  InputAction.match({
    Submit: () => handleSubmit(streamTurn, systemPrompt, events, state),
    MoveCursor: ({ cursor }) => next(moveCursor(state, cursor)),
    DeleteBackward: () =>
      state.cursor === 0
        ? Effect.succeed(Action.Beep())
        : next(
            withInput(
              state,
              String.slice(state.input, 0, state.cursor - 1) +
                String.slice(state.input, state.cursor),
              state.cursor - 1,
            ),
          ),
    DeleteForward: () =>
      state.cursor >= state.input.length
        ? Effect.succeed(Action.Beep())
        : next(
            withInput(
              state,
              String.slice(state.input, 0, state.cursor) +
                String.slice(state.input, state.cursor + 1),
              state.cursor,
            ),
          ),
    InsertText: ({ text }) =>
      next(
        withInput(
          state,
          String.slice(state.input, 0, state.cursor) +
            text +
            String.slice(state.input, state.cursor),
          state.cursor + text.length,
        ),
      ),
    Noop: () => next(state),
  });

const processInput = (
  streamTurn: TerminalChatStreamTurn,
  systemPrompt: string,
  events: Queue.Queue<TerminalChatEvent>,
  input: Terminal.UserInput,
  state: TerminalChatState,
) =>
  applyInputAction(
    streamTurn,
    systemPrompt,
    events,
    state,
  )(toInputAction(input, state));

const processEvent = (
  event: TerminalChatEvent,
  state: TerminalChatState,
): Effect.Effect<Prompt.Action<TerminalChatState, void>> =>
  TerminalChatEvent.match(event, {
    StreamPart: ({ part }) => next(processStreamPart(state, part)),
    TurnComplete: () => next(completeTurn(state)),
    TurnFailed: ({ message }) =>
      next({
        ...state,
        activeTurn: null,
        error: message,
      }),
  });

export const TerminalChat = Effect.fnUntraced(
  function* (
    streamTurn: TerminalChatStreamTurn,
    systemPrompt: string,
    initialInputMessages: ReadonlyArray<ChatMessage> = [],
  ) {
    const sessionScope = yield* Effect.scope;
    const events = yield* Queue.make<TerminalChatEvent>();
    let hasRendered = false;

    const emptyState: TerminalChatState = {
      input: "",
      cursor: 0,
      messages: [],
      activeTurn: null,
      error: null,
    };

    const initialState =
      initialInputMessages.length === 0
        ? emptyState
        : yield* startTerminalChatTurn(
            streamTurn,
            systemPrompt,
            events,
            emptyState,
            [],
            initialInputMessages,
          );

    return yield* Prompt.Custom<TerminalChatState, void, TerminalChatEvent>(
      initialState,
      Queue.asDequeue(events),
      {
        render: Effect.fnUntraced(function* (
          state: TerminalChatState,
          action: Prompt.Action<TerminalChatState, void>,
        ) {
          const terminal = yield* Terminal.Terminal;
          const columns = yield* terminal.columns;

          const innerWidth =
            Number.clamp(columns > 0 ? columns : FALLBACK_WIDTH, {
              minimum: 32,
              maximum: Number.Number.POSITIVE_INFINITY,
            }) - 2;

          const layout = Action.$match(action, {
            Beep: () => ChatLayout(state, innerWidth),
            Submit: () => ChatLayout(state, innerWidth),
            NextFrame: ({ state: nextState }) =>
              ChatLayout(nextState, innerWidth),
            default: () => ChatLayout(state, innerWidth),
          });

          const clear = hasRendered
            ? Box.combine(Cmd.cursorRestorePosition, Cmd.eraseDown)
            : Box.combine(Cmd.cursorSavePosition, Cmd.cursorHide);

          hasRendered = true;

          const cursor =
            action._tag === "Submit"
              ? Box.combine(Cmd.cursorShow, Cmd.cursorNextLine(1))
              : Cmd.cursorHide;

          return yield* Box.renderPretty(
            Box.combine(clear, layout.pipe(Box.combine(cursor))),
          );
        }),
        process: Effect.fnUntraced(function* (
          input: Prompt.ProcessInput<TerminalChatEvent>,
          state: TerminalChatState,
        ) {
          return yield* Match.value(input).pipe(
            Match.tag("Input", (input) =>
              Option.match(getTerminalInput(input), {
                onNone: () => Effect.succeed(Action.Beep()),
                onSome: (event) =>
                  processInput(
                    streamTurn,
                    systemPrompt,
                    events,
                    event,
                    state,
                  ).pipe(Effect.provideService(Scope.Scope, sessionScope)),
              }),
            ),
            Match.tag("Event", ({ value }) => processEvent(value, state)),
            Match.exhaustive,
          );
        }),
        clear: () => Effect.succeed(""),
      },
    );
  },
  (_) => Effect.scoped(_),
);
