import { BrowserSocket } from "@effect/platform-browser";
import type { WebSocketEvent } from "@repo/domain/WebSocket";
import { WebSocketRpc } from "@repo/domain/WebSocket";
import { type Cause, Effect, Layer, {{stack:#if telemetryMetrics}}Metric, {{stack:/if}}Stream } from "effect";
import { type Atom, AtomRpc } from "effect/reactivity";
import { RpcClient, type RpcClientError, RpcSerialization } from "effect/rpc";

const WS_URL = import.meta.env.VITE_WS_URL || "ws://localhost:9000/ws";

{{stack:#if telemetryMetrics}}const socketEvents = Metric.counter("presence.websocket.events", {
  incremental: true,
});
const retried = socketEvents.pipe(Metric.withAttributes({ event: "open_retry" }));
const pingTimedOut = socketEvents.pipe(Metric.withAttributes({ event: "ping_timeout" }));

{{stack:/if}}export class WebSocketClient extends AtomRpc.Service<WebSocketClient>()(
  "WebSocketClient",
  {
    group: WebSocketRpc,
    protocol: RpcClient.layerProtocolSocket({
      retryTransientErrors: true,
{{stack:#if telemetryMetrics}}      onTransientError: () => Metric.update(retried, 1),
{{stack:/if}}{{stack:#if telemetryLogsOrMetrics}}      onPingTimeout: Effect.void.pipe(
{{stack:/if}}{{stack:#if telemetryMetrics}}        Effect.andThen(Metric.update(pingTimedOut, 1)),
{{stack:/if}}{{stack:#if telemetryLogs}}        Effect.andThen(Effect.logWarning("Presence WebSocket ping timed out")),
{{stack:/if}}{{stack:#if telemetryLogsOrMetrics}}      ),
{{stack:/if}}    }).pipe(
      Layer.provide(BrowserSocket.layerWebSocket(WS_URL)),
      Layer.provide(RpcSerialization.layerNdjson),
    ),
  },
) {}

export const presenceSubscriptionAtom: Atom.AtomResultFn<
  void,
  ReadonlyArray<WebSocketEvent>,
  RpcClientError.RpcClientError | Cause.NoSuchElementError
> = WebSocketClient.runtime.fn(() =>
  Effect.gen(function* () {
    const client = yield* WebSocketClient;
    // biome-ignore lint/suspicious/noConfusingVoidType: RPC with no payload requires void argument
    return client("subscribe", undefined as void);
  }).pipe(
    Effect.map((stream) =>
      stream.pipe(
        // NOTE: Cap event accumulation at 100 to prevent memory growth in long sessions.
        Stream.scan<Array<WebSocketEvent>, WebSocketEvent>(
          () => [],
          (acc, event) => {
            const updated = [...acc, event];
            return updated.length > 100 ? updated.slice(-100) : updated;
          },
        ),
      ),
    ),
    Stream.unwrap,
  ),
);
