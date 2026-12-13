import {
  ChatStepLimit,
  ChatStreamPart,
  type UsageMetadata,
} from "@repo/domain/Chat";
import {
  Array as Arr,
  String as Str,
{{stack:#if telemetryEnabled}}  Cause,
  Clock,
  Context,
  Duration,
{{stack:/if}}  Effect,
{{stack:#if telemetryEnabled}}  Exit,
{{stack:/if}}  Inspectable,
  Match,
{{stack:#if telemetryMetrics}}  Metric,
{{stack:/if}}  Option,
  Schema,
  Stream,
} from "effect";
import type { Response{{stack:#if telemetryMetrics}}, Tool, Toolkit{{stack:/if}} } from "effect/ai";

{{stack:#if telemetryMetrics}}const turns = Metric.counter("ai.chat.turns", { incremental: true });
const turnDuration = Metric.timer("ai.chat.turn.duration");
const firstTextDuration = Metric.timer("ai.chat.turn.first_text");
const modelRounds = Metric.counter("ai.chat.model.rounds", {
  incremental: true,
});
const roundsPerTurn = Metric.histogram("ai.chat.model.rounds_per_turn", {
  boundaries: [0, 1, 2, 3, 5, 8, 12],
});
const missingUsage = Metric.counter("ai.chat.model.usage_missing", {
  incremental: true,
});
const inputTokens = Metric.counter("ai.chat.model.input_tokens", {
  incremental: true,
});
const outputTokens = Metric.counter("ai.chat.model.output_tokens", {
  incremental: true,
});
const toolCalls = Metric.counter("ai.chat.tool.calls", { incremental: true });
const toolDuration = Metric.timer("ai.chat.tool.duration");

{{stack:/if}}const encodeDisplayValue = Schema.encodeUnknownOption(
  Schema.fromJsonString(Schema.Unknown, { space: 2 }),
);

const displayValue = Match.type<unknown>().pipe(
  Match.when(Match.string, (value) => value),
  Match.orElse((value) =>
    Option.getOrElse(encodeDisplayValue(value), () =>
      Inspectable.toStringUnknown(value, 2),
    ),
  ),
);

class ChatStreamError extends Schema.TaggedError<
  ChatStreamError,
  { readonly brand: unique symbol }
>()("ChatStreamError", { message: Schema.String }) {}

type ChatStreamState = {
  rounds: number;
  finishReason: Response.FinishReason | undefined;
  approval: string | undefined;
  usage: UsageMetadata | undefined;
  pending: ReadonlySet<string>;
  sawToolCall: boolean;
};

const initialState: ChatStreamState = {
  rounds: 0,
  finishReason: undefined,
  approval: undefined,
  usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
  pending: new Set(),
  sawToolCall: false,
};

type Transition = readonly [
  state: ChatStreamState,
  events: ReadonlyArray<ChatStreamPart>,
];

const recordPart = (
  state: ChatStreamState,
  part: Response.AnyPart,
): Transition | ChatStreamError => {
  // The first part after a native finish opens a new round, even for framing parts.
  const current =
    state.finishReason === undefined
      ? state
      : { ...state, finishReason: undefined, sawToolCall: false };

  return Match.value(part).pipe(
    Match.withReturnType<Transition | ChatStreamError>(),
    Match.discriminator("type")(
      "text",
      "text-start",
      "text-end",
      "reasoning",
      "reasoning-start",
      "reasoning-end",
      "tool-params-start",
      "tool-params-delta",
      "tool-params-end",
      "file",
      "source",
      "response-metadata",
      () => [current, []],
    ),
    Match.discriminatorsExhaustive("type")({
      "reasoning-delta": ({ delta }) => [
        current,
        [ChatStreamPart.cases.reasoning.make({ delta })],
      ],
      "text-delta": ({ delta }) => [
        current,
        [ChatStreamPart.cases.text.make({ delta })],
      ],
      "tool-call": ({ id, name, params }) => {
        const input =
          params === undefined ? "" : Str.trim(displayValue(params));

        const tool = { id, name };

        return [
          {
            ...current,
            pending: new Set([...current.pending, id]),
            sawToolCall: true,
          },
          [
            ChatStreamPart.cases["tool-start"].make(
              input ? { ...tool, input } : tool,
            ),
          ],
        ];
      },
      "tool-result": ({ id, name, preliminary, isFailure, result }) => {
        if (preliminary) return [current, []];

        const pending = new Set(current.pending);
        pending.delete(id);
        const display = displayValue(result);

        const event = isFailure
          ? ChatStreamPart.cases["tool-failure"].make({
              id,
              name,
              error: display,
            })
          : ChatStreamPart.cases["tool-success"].make({
              id,
              name,
              output: display,
            });

        return [{ ...current, pending }, [event]];
      },
      error: ({ error }) =>
        new ChatStreamError({ message: displayValue(error) }),
      "tool-approval-request": ({ toolCallId }) => [
        { ...current, approval: toolCallId },
        [],
      ],
      finish: (part) => {
        const inputTokens = part.usage.inputTokens.total;
        const outputTokens = part.usage.outputTokens.total;
        const { usage } = current;

        const nextUsage =
          usage !== undefined &&
          inputTokens !== undefined &&
          outputTokens !== undefined
            ? {
                promptTokens: usage.promptTokens + inputTokens,
                completionTokens: usage.completionTokens + outputTokens,
                totalTokens: usage.totalTokens + inputTokens + outputTokens,
              }
            : undefined;

        return [
          {
            ...current,
            rounds: current.rounds + 1,
            finishReason: part.reason,
            usage: nextUsage,
          },
          [],
        ];
      },
    }),
  );
};

const MissingFinish = new ChatStreamError({
  message: "The model stream ended without a final finish.",
});

const finishChat = (
  state: ChatStreamState,
  maxSteps: number,
): Transition | ChatStreamError => {
  const { approval, pending, finishReason, sawToolCall, rounds, usage } = state;

  if (approval !== undefined) {
    return new ChatStreamError({
      message: `Tool call ${approval} requires approval, which this chat does not support.`,
    });
  }

  if (pending.size > 0) {
    return new ChatStreamError({
      message: `Tool calls awaiting results: ${Arr.join([...pending], ", ")}`,
    });
  }

  const finish = (reason: string): Transition => [
    state,
    [ChatStreamPart.cases.finish.make({ reason, usage })],
  ];

  return Match.value(finishReason).pipe(
    Match.when(
      "error",
      () => new ChatStreamError({ message: "The model reported an error." }),
    ),
    Match.when(
      "pause",
      () =>
        new ChatStreamError({
          message: "The model paused and this chat cannot resume it.",
        }),
    ),
    Match.when("tool-calls", () => {
      if (!sawToolCall) {
        return new ChatStreamError({
          message: "The model finished a tool round without calling a tool.",
        });
      }

      return rounds < maxSteps ? MissingFinish : finish(ChatStepLimit.reason);
    }),
    Match.when(undefined, () => MissingFinish),
    Match.whenOr(
      "stop",
      "length",
      "content-filter",
      "other",
      "unknown",
      finish,
    ),
    Match.exhaustive,
  );
};

// Appending a marker limits finalization to normal upstream completion.
const EndOfResponse = Symbol("EndOfResponse");

export const chatEvents = <E, R>(
  parts: Stream.Stream<Response.AnyPart, E, R>,
  maxSteps: number,
) => {
  const transition = Effect.fnUntraced(function* (
    state: ChatStreamState,
    part: Response.AnyPart | typeof EndOfResponse,
  ): Effect.fn.Return<Transition, ChatStreamError> {
    const next =
      part === EndOfResponse
        ? finishChat(state, maxSteps)
        : recordPart(state, part);

    if ("_tag" in next) return yield* next;

    return next;
  });

  return parts.pipe(
{{stack:#if telemetryEnabled}}    Stream.tap(observeModelPart),
{{stack:/if}}
    Stream.concat(Stream.succeed(EndOfResponse)),
    Stream.mapAccumEffect(() => initialState, transition),
  );
};

{{stack:#if telemetryEnabled}}const CurrentChatTurn = Context.Reference<
  { rounds: number; providerFinishes: number } | undefined
>(
  "@repo/ai/CurrentChatTurn",
  { defaultValue: () => undefined },
);

const observeModelPart = Effect.fnUntraced(function* (part: Response.AnyPart) {
  if (part.type !== "finish") return;

  const turn = yield* CurrentChatTurn;
  if (turn !== undefined) {
    if (turn.providerFinishes > 0) {
      turn.providerFinishes -= 1;
      return;
    }
    turn.rounds += 1;
  }
{{stack:/if}}{{stack:#if telemetryMetrics}}  yield* recordRoundUsage(part.usage.inputTokens.total, part.usage.outputTokens.total);
{{stack:/if}}{{stack:#if telemetryEnabled}}});

{{stack:/if}}{{stack:#if telemetryMetrics}}const recordRoundUsage = Effect.fnUntraced(function* (
  input: number | undefined,
  output: number | undefined,
) {
  yield* Metric.update(modelRounds, 1);
  if (input !== undefined) yield* Metric.update(inputTokens, input);
  if (output !== undefined) yield* Metric.update(outputTokens, output);
  if (input === undefined || output === undefined) {
    yield* Metric.update(missingUsage, 1);
  }
}, Effect.uninterruptible);

{{stack:/if}}{{stack:#if telemetryEnabled}}export const observeProviderRound = Effect.fnUntraced(function* ({{stack:/if}}{{stack:#if telemetryMetrics}}
  input: number,
  output: number,
{{stack:/if}}{{stack:#if telemetryEnabled}}) {
  const turn = yield* CurrentChatTurn;
  if (turn === undefined) return;

  // Effect can wait for the toolkit before forwarding the provider's finish.
  turn.providerFinishes += 1;
  turn.rounds += 1;
{{stack:/if}}{{stack:#if telemetryMetrics}}  yield* recordRoundUsage(input, output);
{{stack:/if}}{{stack:#if telemetryEnabled}}}, Effect.uninterruptible);

{{stack:/if}}{{stack:#if telemetryMetrics}}type ToolOutcome = "completed" | "failed" | "unfinished";

const toolFailure = <E>(cause: Cause.Cause<E>): ToolOutcome =>
  Cause.hasInterruptsOnly(cause) ? "unfinished" : "failed";

const recordTool = Effect.fnUntraced(function* (
  started: bigint,
  outcome: ToolOutcome,
) {
  const now = yield* Clock.monotonicTimeNanos;
  const attributes = { outcome };
  yield* Metric.update(Metric.withAttributes(toolCalls, attributes), 1);
  yield* Metric.update(
    Metric.withAttributes(toolDuration, attributes),
    Duration.nanos(now - started),
  );
});

export const observeChatToolkit = <Tools extends Record<string, Tool.Any>>(
  toolkit: Toolkit.WithHandler<Tools>,
): Toolkit.WithHandler<Tools> => ({
  tools: toolkit.tools,
  handle: Effect.fnUntraced(function* (...args) {
    const started = yield* Clock.monotonicTimeNanos;
    const source = yield* toolkit
      .handle(...args)
      .pipe(
        Effect.tapCause((cause) => recordTool(started, toolFailure(cause))),
      );
    let outcome: ToolOutcome = "unfinished";

    return source.pipe(
      Stream.tap((part) =>
        Effect.sync(() => {
          if (!part.preliminary)
            outcome = part.isFailure ? "failed" : "completed";
        }),
      ),
      Stream.onExit((exit) =>
        recordTool(
          started,
          Exit.isFailure(exit) ? toolFailure(exit.cause) : outcome,
        ),
      ),
    );
  }),
});

{{stack:/if}}{{stack:#if telemetryEnabled}}const observeTurn = <E, R>(source: Stream.Stream<ChatStreamPart, E, R>) =>
  Stream.unwrap(
    Effect.gen(function* () {
      const started = yield* Clock.monotonicTimeNanos;
{{stack:/if}}{{stack:#if telemetryTraces}}      // The finalizer can run outside the span context on downstream cancellation.
      const span = yield* Effect.option(Effect.currentSpan);
{{stack:/if}}{{stack:#if telemetryEnabled}}      const turn = { rounds: 0, providerFinishes: 0 };
      let firstText: Duration.Duration | undefined;
      let outcome: "completed" | "failed" | "cancelled" = "cancelled";

      const observeEvent = Effect.fnUntraced(function* (part: ChatStreamPart) {
        if (ChatStreamPart.guards.finish(part)) outcome = "completed";
        if (ChatStreamPart.guards.error(part)) outcome = "failed";
        if (
          !ChatStreamPart.guards.text(part) ||
          part.delta.length === 0 ||
          firstText !== undefined
        )
          return;
        const now = yield* Clock.monotonicTimeNanos;
        firstText = Duration.nanos(now - started);
{{stack:/if}}{{stack:#if telemetryMetrics}}        yield* Metric.update(firstTextDuration, firstText);
{{stack:/if}}{{stack:#if telemetryEnabled}}      });

      const observeExit = Effect.fnUntraced(function* (
        exit: Exit.Exit<unknown, E>,
      ) {
        if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause)) {
          outcome = "failed";
        }
{{stack:/if}}{{stack:#if telemetryLogsOrMetrics}}        const now = yield* Clock.monotonicTimeNanos;
        const elapsed = Duration.nanos(now - started);
{{stack:/if}}{{stack:#if telemetryMetrics}}        yield* Metric.update(Metric.withAttributes(turns, { outcome }), 1);
        yield* Metric.update(roundsPerTurn, turn.rounds);
        yield* Metric.update(
          Metric.withAttributes(turnDuration, { outcome }),
          elapsed,
        );
{{stack:/if}}{{stack:#if telemetryTraces}}        if (Option.isSome(span)) {
          span.value.attribute("ai.chat.outcome", outcome);
          span.value.attribute("ai.chat.model.rounds", turn.rounds);
          if (firstText !== undefined) {
            span.value.attribute(
              "ai.chat.first_text_ms",
              Duration.toMillis(firstText),
            );
          }
        }
{{stack:/if}}{{stack:#if telemetryLogs}}        if (outcome === "cancelled") {
          yield* Effect.logDebug("Chat generation cancelled").pipe(
            Effect.annotateLogs({
              outcome,
              durationMs: Duration.toMillis(elapsed),
              modelRounds: turn.rounds,
              textStarted: firstText !== undefined,
            }),
          );
        }
{{stack:/if}}{{stack:#if telemetryEnabled}}      });

      return source.pipe(
        Stream.tap(observeEvent),
        Stream.onExit(observeExit),
        Stream.provideService(CurrentChatTurn, turn),
      );
    }),
  ).pipe(Stream.withSpan("AiChatService.generation"));

export const observeChatTurn = <E, R>(
  source: Stream.Stream<ChatStreamPart, E, R>,
) =>
  Stream.unwrap(
    Effect.map(CurrentChatTurn, (turn) =>
      // App entry points observe preparation as well as generation.
      turn === undefined ? observeTurn(source) : source,
    ),
  );
{{stack:/if}}
