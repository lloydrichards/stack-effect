/** Observability for MCP operations used to prepare a chat turn. */
{{stack:#if telemetryEnabled}}import {
  Cause,
  Clock,
  Duration,
  Effect,
  Exit,
  Layer,
{{stack:/if}}{{stack:#if telemetryMetrics}}  Metric,
{{stack:/if}}{{stack:#if telemetryEnabled}}  Option,
  Predicate,
} from "effect";
{{stack:/if}}{{stack:#if noTelemetry}}import { type Effect, Function, Predicate } from "effect";
{{stack:/if}}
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

{{stack:/if}}/** Classifies access failures without recording the remote error text. */
export const mcpClientFailure = ({ reason }: McpClientError.McpClientError) => {
  if (
    Predicate.isTagged(reason, "HttpError") &&
    (reason.status === 401 || reason.status === 403)
  ) {
    return "access-denied";
  }

  return reason._tag;
};

/** Records the outcome and elapsed time while preserving the operation's result. */
export const observeMcpPreparation =
  <E>({{stack:#if noTelemetry}}_{{stack:/if}}step: Step, {{stack:#if noTelemetry}}_{{stack:/if}}classify: (error: E) => string) =>
  <A, Failure extends E, R>(effect: Effect.Effect<A, Failure, R>) => {
{{stack:#if telemetryEnabled}}    const observed = Effect.gen(function* () {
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
{{stack:/if}}{{stack:#if telemetryMetrics}}            yield* Metric.update(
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
{{stack:/if}}{{stack:#if telemetryEnabled}}          }),
        ),
      );
    });
{{stack:/if}}{{stack:#if telemetryTraces}}    if (step === "connection/initialize") {
      // End the span with a successful Exit value before replaying the remote error.
      return observed.pipe(
        Effect.exit,
        Effect.withSpan("McpClient.initialize"),
        Effect.flatten,
      );
    }
    if (step === "connection/configure") {
      return observed.pipe(Effect.withSpan("McpClient.configure"));
    }
{{stack:/if}}{{stack:#if telemetryEnabled}}    return observed;
{{stack:/if}}{{stack:#if noTelemetry}}    return effect;
{{stack:/if}}  };

/** Observes the MCP connection as its layer initializes. */
{{stack:#if telemetryEnabled}}export const observeMcpClient = <A, R>(
  client: Layer.Layer<A, McpClientError.McpClientError, R>,
) =>
  Layer.effectContext(
    Layer.build(client).pipe(
      observeMcpPreparation("connection/initialize", mcpClientFailure),
    ),
  );
{{stack:/if}}{{stack:#if noTelemetry}}export const observeMcpClient = Function.identity;
{{stack:/if}}
