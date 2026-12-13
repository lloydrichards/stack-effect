/** Observability for browser consumers of the chat RPC stream. */
import { ChatStreamPart } from "@repo/domain/Chat";
import {
  Cause,
  Clock,
  Duration,
  Effect,
{{stack:#if telemetryMetrics}}  Metric,
{{stack:/if}}  Stream,
  Tracer,
} from "effect";

{{stack:#if telemetryMetrics}}const streams = Metric.counter("browser.chat.streams", { incremental: true });
const streamDuration = Metric.timer("browser.chat.stream.duration");
const firstTextDuration = Metric.timer("browser.chat.stream.first_text");

{{stack:/if}}type Outcome =
  | "completed"
  | "application_error"
  | "transport_error"
  | "early_eof"
  | "cancelled";

/**
 * Record a chat stream's outcome and time to first text without changing its parts or errors.
 * Pass a stable client label for telemetry.
 */
export const observeChatStream =
  (client: string) =>
  <E, R>(source: Stream.Stream<ChatStreamPart, E, R>) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const started = yield* Clock.monotonicTimeNanos;

        const span = yield* Effect.makeSpanScoped("ChatBrowser.stream", {
          attributes: { "browser.chat.client": client },
        });

        let outcome: Outcome | undefined;
        let firstText: Duration.Duration | undefined;

        const observePart = Effect.fnUntraced(function* (part: ChatStreamPart) {
          if (ChatStreamPart.guards.finish(part)) outcome ??= "completed";

          if (ChatStreamPart.guards.error(part))
            outcome ??= "application_error";

          if (
            firstText === undefined &&
            ChatStreamPart.guards.text(part) &&
            part.delta.length > 0
          ) {
            firstText = Duration.nanos(
              (yield* Clock.monotonicTimeNanos) - started,
            );
          }
        });

        const record = Effect.gen(function* () {
          const result = outcome ?? "cancelled";
          span.attribute("browser.chat.outcome", result);

          if (firstText !== undefined) {
            span.attribute(
              "browser.chat.first_text_ms",
              Duration.toMillis(firstText),
            );
          }

{{stack:#if telemetryLogsOrMetrics}}          const elapsed = Duration.nanos(
            (yield* Clock.monotonicTimeNanos) - started,
          );
{{stack:/if}}{{stack:#if telemetryMetrics}}          const attributes = { client, outcome: result };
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
{{stack:/if}}{{stack:#if telemetryLogs}}          if (result === "early_eof" || result === "application_error") {
            yield* Effect.logWarning(
              "Browser chat ended before completion",
            ).pipe(
              Effect.annotateLogs({
                client,
                outcome: result,
                durationMs: Duration.toMillis(elapsed),
              }),
            );
          }
{{stack:/if}}        });

        return source.pipe(
          Stream.tap(observePart),
          Stream.onEnd(
            Effect.sync(() => {
              outcome ??= "early_eof";
            }),
          ),
          Stream.tapCause((cause) =>
            Effect.sync(() => {
              if (!Cause.hasInterruptsOnly(cause)) outcome = "transport_error";
            }),
          ),
          Stream.ensuring(record),
          Stream.provideService(Tracer.ParentSpan, span),
        );
      }),
    );
