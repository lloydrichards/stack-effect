import { BrowserSocket } from "@effect/platform-browser";
import { WebSocketRpc } from "@repo/domain/WebSocket";
{{stack:#if module=client-foldkit-ws-presence-telemetry}}import { presenceSocketTelemetry } from "@repo/observability/Presence";
{{stack:/if}}import { Context, Layer } from "effect";
import {
  RpcClient as EffectRpcClient,
  type RpcClientError,
  RpcSerialization,
} from "effect/rpc";

const WS_URL = import.meta.env["VITE_WS_URL"] || "ws://localhost:9000/ws";

type WsRpcClient = EffectRpcClient.FromGroup<
  typeof WebSocketRpc,
  RpcClientError.RpcClientError
>;

const WsProtocolLayer = EffectRpcClient.layerProtocolSocket({
  retryTransientErrors: true,
{{stack:#if module=client-foldkit-ws-presence-telemetry}}  ...presenceSocketTelemetry,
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
