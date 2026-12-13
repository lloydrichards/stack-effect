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
import type { Response } from "effect/ai";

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

const displayValue = (value: unknown) =>
  typeof value === "string"
    ? value
    : Option.getOrElse(encodeDisplayValue(value), () =>
        Inspectable.toStringUnknown(value, 2),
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

        return [
          {
            ...current,
            pending: new Set([...current.pending, id]),
            sawToolCall: true,
          },
          [
            ChatStreamPart.cases["tool-start"].make({
              id,
              name,
              ...(input ? { input } : {}),
            }),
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

  const reason = Match.value(finishReason).pipe(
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

      return rounds < maxSteps ? MissingFinish : ChatStepLimit.reason;
    }),
    Match.when(undefined, () => MissingFinish),
    Match.whenOr(
      "stop",
      "length",
      "content-filter",
      "other",
      "unknown",
      (reason) => reason,
    ),
    Match.exhaustive,
  );

  return typeof reason === "string"
    ? [state, [ChatStreamPart.cases.finish.make({ reason, usage })]]
    : reason;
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

{{stack:#if noTelemetry}}  return parts.pipe(
    Stream.concat(Stream.succeed(EndOfResponse)),
    Stream.mapAccumEffect(() => initialState, transition),
  );
{{stack:/if}}{{stack:#if telemetryEnabled}}  const toEvents = (source: Stream.Stream<Response.AnyPart, E, R>) =>
    source.pipe(
      Stream.concat(Stream.succeed(EndOfResponse)),
      Stream.mapAccumEffect(() => initialState, transition),
    );

  return Stream.unwrap(
    Effect.gen(function* () {
      const started = yield* Clock.currentTimeNanos;
{{stack:/if}}{{stack:#if telemetryTraces}}      // The finalizer can run outside the span context on downstream cancellation.
      const span = yield* Effect.option(Effect.currentSpan);
{{stack:/if}}{{stack:#if telemetryEnabled}}      let rounds = 0;
      let firstText: Duration.Duration | undefined;
      let finished = false;
{{stack:/if}}{{stack:#if telemetryMetrics}}      const pendingTools = new Map<string, bigint>();
{{stack:/if}}{{stack:#if telemetryEnabled}}
      const countRound = (part: Response.AnyPart) =>
        Effect.sync(() => {
          if (part.type === "finish") rounds += 1;
        });

{{stack:/if}}{{stack:#if telemetryMetrics}}      const observeModelPart = Effect.fnUntraced(function* (
        part: Response.AnyPart,
      ) {
        if (part.type === "finish") {
          yield* Metric.update(modelRounds, 1);
          const input = part.usage.inputTokens.total;
          const output = part.usage.outputTokens.total;
          if (input !== undefined) yield* Metric.update(inputTokens, input);
          if (output !== undefined) yield* Metric.update(outputTokens, output);
          if (input === undefined || output === undefined) {
            yield* Metric.update(missingUsage, 1);
          }
        }
        if (part.type === "tool-call") {
          pendingTools.set(part.id, yield* Clock.currentTimeNanos);
        }
        if (part.type === "tool-result" && !part.preliminary) {
          const toolStart = pendingTools.get(part.id);
          if (toolStart === undefined) return;
          pendingTools.delete(part.id);
          const outcome = part.isFailure ? "failed" : "completed";
          yield* Metric.update(
            Metric.withAttributes(toolCalls, { outcome }),
            1,
          );
          const now = yield* Clock.currentTimeNanos;
          yield* Metric.update(
            Metric.withAttributes(toolDuration, { outcome }),
            Duration.nanos(now - toolStart),
          );
        }
      });

{{stack:/if}}{{stack:#if telemetryEnabled}}
      const observeEvent = Effect.fnUntraced(function* (part: ChatStreamPart) {
        if (part._tag === "finish") finished = true;
        if (
          part._tag !== "text" ||
          part.delta.length === 0 ||
          firstText !== undefined
        )
          return;
        const now = yield* Clock.currentTimeNanos;
        firstText = Duration.nanos(now - started);
{{stack:/if}}{{stack:#if telemetryMetrics}}        yield* Metric.update(firstTextDuration, firstText);
{{stack:/if}}{{stack:#if telemetryEnabled}}      });

      const observeExit = Effect.fnUntraced(function* (
        exit: Exit.Exit<unknown, E | ChatStreamError>,
      ) {
        let outcome: "completed" | "failed" | "cancelled" = "cancelled";
        if (finished) {
          outcome = "completed";
        } else if (
          Exit.isFailure(exit) &&
          !Cause.hasInterruptsOnly(exit.cause)
        ) {
          outcome = "failed";
        }
{{stack:/if}}{{stack:#if telemetryLogsOrMetrics}}        const now = yield* Clock.currentTimeNanos;
        const elapsed = Duration.nanos(now - started);
{{stack:/if}}{{stack:#if telemetryMetrics}}        yield* Metric.update(Metric.withAttributes(turns, { outcome }), 1);
        yield* Metric.update(roundsPerTurn, rounds);
        yield* Metric.update(
          Metric.withAttributes(turnDuration, { outcome }),
          elapsed,
        );
        if (pendingTools.size > 0) {
          yield* Metric.update(
            Metric.withAttributes(toolCalls, { outcome: "unfinished" }),
            pendingTools.size,
          );
        }
{{stack:/if}}{{stack:#if telemetryTraces}}        if (Option.isSome(span)) {
          span.value.attribute("ai.chat.outcome", outcome);
          span.value.attribute("ai.chat.model.rounds", rounds);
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
              modelRounds: rounds,
              textStarted: firstText !== undefined,
            }),
          );
        }
{{stack:/if}}{{stack:#if telemetryEnabled}}      });

      return toEvents(
        parts.pipe(Stream.tap(countRound){{stack:/if}}{{stack:#if telemetryMetrics}}, Stream.tap(observeModelPart){{stack:/if}}{{stack:#if telemetryEnabled}}),
      ).pipe(
        Stream.tap(observeEvent),
        Stream.onExit(observeExit),
      );
    }),
  );
{{stack:/if}}};
