import { Cause, Clock, Duration, Effect, Exit, {{stack:#if telemetryMetrics}}Metric, {{stack:/if}}Option, Predicate } from "effect";
import type { McpClientError } from "effect/ai";

type Step =
  | "connection/configure"
  | "connection/initialize"
  | "tools/discover"
  | "tools/merge"
  | "resources/read"
  | "prompts/list"
  | "prompts/render";

{{stack:#if telemetryMetrics}}const preparations = Metric.counter("mcp.chat.preparations", {
  incremental: true,
});
const preparationDuration = Metric.timer("mcp.chat.preparation.duration");

{{stack:/if}}export const mcpClientFailure = ({ reason }: McpClientError.McpClientError) => {
  if (
    Predicate.isTagged(reason, "HttpError") &&
    (reason.status === 401 || reason.status === 403)
  ) {
    return "access-denied";
  }
  return reason._tag;
};

export const observeMcpPreparation =
  <E>(step: Step, classify: (error: E) => string) =>
  <A, Failure extends E, R>(effect: Effect.Effect<A, Failure, R>) =>
    Effect.gen(function* () {
      const started = yield* Clock.monotonicTimeNanos;
      return yield* effect.pipe(
        Effect.onExit(
          Effect.fnUntraced(function* (exit) {
            let outcome = "completed";
            if (Exit.isFailure(exit)) {
              outcome = Cause.hasInterruptsOnly(exit.cause)
                ? "cancelled"
                : Cause.findErrorOption(exit.cause).pipe(
                    Option.match({ onNone: () => "failed", onSome: classify }),
                  );
            }
            const finished = yield* Clock.monotonicTimeNanos;
            const elapsed = Duration.nanos(finished - started);
{{stack:#if telemetryMetrics}}            yield* Metric.update(
              Metric.withAttributes(preparations, { step, outcome }),
              1,
            );
            yield* Metric.update(
              Metric.withAttributes(preparationDuration, { step, outcome }),
              elapsed,
            );
{{stack:/if}}{{stack:#if telemetryTraces}}            yield* Effect.annotateCurrentSpan({
              [`mcp.chat.${step}.outcome`]: outcome,
              [`mcp.chat.${step}.duration_ms`]: Duration.toMillis(elapsed),
            });
{{stack:/if}}{{stack:#if telemetryLogs}}            if (outcome !== "completed" && outcome !== "cancelled") {
              yield* Effect.logWarning("MCP chat preparation failed").pipe(
                Effect.annotateLogs({
                  step,
                  outcome,
                  durationMs: Duration.toMillis(elapsed),
                }),
              );
            }
{{stack:/if}}          }),
        ),
      );
    });
