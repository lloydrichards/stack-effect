import { BrowserSocket } from "@effect/platform-browser";
import { WebSocketRpc } from "@repo/domain/WebSocket";
import { Context, Layer{{stack:#if telemetryLogsOrMetrics}}, Effect{{stack:/if}}{{stack:#if telemetryMetrics}}, Metric{{stack:/if}} } from "effect";
import {
  RpcClient as EffectRpcClient,
  type RpcClientError,
  RpcSerialization,
} from "effect/rpc";

const WS_URL = import.meta.env["VITE_WS_URL"] || "ws://localhost:9000/ws";

{{stack:#if telemetryMetrics}}const socketEvents = Metric.counter("presence.websocket.events", {
  incremental: true,
});
const retried = socketEvents.pipe(Metric.withAttributes({ event: "open_retry" }));
const pingTimedOut = socketEvents.pipe(Metric.withAttributes({ event: "ping_timeout" }));

{{stack:/if}}type WsRpcClient = EffectRpcClient.FromGroup<
  typeof WebSocketRpc,
  RpcClientError.RpcClientError
>;

const WsProtocolLayer = EffectRpcClient.layerProtocolSocket({
  retryTransientErrors: true,
{{stack:#if telemetryMetrics}}  onTransientError: () => Metric.update(retried, 1),
{{stack:/if}}{{stack:#if telemetryLogsOrMetrics}}  onPingTimeout: Effect.void.pipe(
{{stack:/if}}{{stack:#if telemetryMetrics}}    Effect.andThen(Metric.update(pingTimedOut, 1)),
{{stack:/if}}{{stack:#if telemetryLogs}}    Effect.andThen(Effect.logWarning("Presence WebSocket ping timed out")),
{{stack:/if}}{{stack:#if telemetryLogsOrMetrics}}  ),
{{stack:/if}}}).pipe(
  Layer.provide(BrowserSocket.layerWebSocket(WS_URL)),
  Layer.provide(RpcSerialization.layerNdjson),
);

export class WsClient extends Context.Service<WsClient, WsRpcClient>()(
  "WsClient",
) {
  static readonly layer = Layer.effect(
    WsClient,
    EffectRpcClient.make(WebSocketRpc),
  ).pipe(Layer.provide(WsProtocolLayer));
}
