import { ChatStreamPart } from "@repo/domain/Chat";
import {
  Cause,
  Clock,
  Duration,
  Effect,
  Exit,
{{stack:#if telemetryMetrics}}  Metric,
{{stack:/if}}{{stack:#if telemetryTraces}}  Option,
{{stack:/if}}  Stream,
} from "effect";

{{stack:#if telemetryMetrics}}const streams = Metric.counter("browser.chat.streams", { incremental: true });
const streamDuration = Metric.timer("browser.chat.stream.duration");
const firstTextDuration = Metric.timer("browser.chat.stream.first_text");

{{stack:/if}}export const observeChatStream =
  (client: "react" | "foldkit") =>
  <E, R>(source: Stream.Stream<ChatStreamPart, E, R>) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const started = yield* Clock.monotonicTimeNanos;
{{stack:#if telemetryTraces}}        // A downstream subscription can cancel outside the stream's span context.
        const span = yield* Effect.option(Effect.currentSpan);
{{stack:/if}}        let terminal: "completed" | "application_error" | undefined;
        let firstText: Duration.Duration | undefined;
        let reachedEnd = false;

        const observePart = Effect.fnUntraced(function* (part: ChatStreamPart) {
          if (ChatStreamPart.guards.finish(part)) terminal ??= "completed";
          if (ChatStreamPart.guards.error(part)) terminal ??= "application_error";
          if (
            ChatStreamPart.guards.text(part) &&
            part.delta.length > 0 &&
            firstText === undefined
          ) {
            const received = yield* Clock.monotonicTimeNanos;
            firstText = Duration.nanos(received - started);
          }
        });
        // A reader that stops early never reaches this source-end marker.
        const markEnd = Stream.fromEffectDrain(
          Effect.sync(() => {
            reachedEnd = true;
          }),
        );
        const observeExit = Effect.fnUntraced(function* (
          exit: Exit.Exit<unknown, E>,
        ) {
          const outcome =
            Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause)
              ? "transport_error"
              : (terminal ?? (reachedEnd ? "early_eof" : "cancelled"));
{{stack:#if telemetryLogsOrMetrics}}          const finished = yield* Clock.monotonicTimeNanos;
          const elapsed = Duration.nanos(finished - started);
{{stack:/if}}{{stack:#if telemetryMetrics}}          const attributes = { client, outcome };

          yield* Metric.update(Metric.withAttributes(streams, attributes), 1);
          yield* Metric.update(
            Metric.withAttributes(streamDuration, attributes),
            elapsed,
          );
          if (firstText !== undefined) {
            yield* Metric.update(
              Metric.withAttributes(firstTextDuration, attributes),
              firstText,
            );
          }
{{stack:/if}}{{stack:#if telemetryTraces}}          if (Option.isSome(span)) {
            span.value.attribute("browser.chat.client", client);
            span.value.attribute("browser.chat.outcome", outcome);
            if (firstText !== undefined) {
              span.value.attribute(
                "browser.chat.first_text_ms",
                Duration.toMillis(firstText),
              );
            }
          }
{{stack:/if}}{{stack:#if telemetryLogs}}          if (outcome === "early_eof" || outcome === "application_error") {
            yield* Effect.logWarning("Browser chat ended before completion").pipe(
              Effect.annotateLogs({
                client,
                outcome,
                durationMs: Duration.toMillis(elapsed),
              }),
            );
          }
{{stack:/if}}        });

        return source.pipe(
          Stream.tap(observePart),
          Stream.concat(markEnd),
          Stream.onExit(observeExit),
        );
      }),
    ){{stack:#if telemetryTraces}}.pipe(Stream.withSpan("ChatBrowser.stream")){{stack:/if}};
