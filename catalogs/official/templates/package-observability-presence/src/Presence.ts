/** Browser WebSocket telemetry for Presence clients. */
{{stack:#if telemetryLogsOrMetrics}}import {
  Effect,
{{stack:/if}}{{stack:#if telemetryMetrics}}  Metric,
{{stack:/if}}{{stack:#if telemetryLogsOrMetrics}}} from "effect";

{{stack:/if}}{{stack:#if telemetryMetrics}}const socketEvents = Metric.counter("presence.websocket.events", {
  incremental: true,
});
const retries = socketEvents.pipe(Metric.withAttributes({ event: "open_retry" }));
const pingTimeouts = socketEvents.pipe(
  Metric.withAttributes({ event: "ping_timeout" }),
);

{{stack:/if}}/** Records socket retries and ping timeouts through Effect RPC protocol hooks. */
export const presenceSocketTelemetry = {
{{stack:#if telemetryMetrics}}  onTransientError: () => Metric.update(retries, 1),
{{stack:/if}}{{stack:#if telemetryLogsOrMetrics}}  onPingTimeout: Effect.gen(function* () {
{{stack:/if}}{{stack:#if telemetryMetrics}}    yield* Metric.update(pingTimeouts, 1);
{{stack:/if}}{{stack:#if telemetryLogs}}    yield* Effect.logWarning("Presence WebSocket ping timed out");
{{stack:/if}}{{stack:#if telemetryLogsOrMetrics}}  }),
{{stack:/if}}};
