import { Config, Effect, Layer, Option, Record, Redacted } from "effect";
import { McpClient, McpProtocol } from "effect/ai";
import { FetchHttpClient } from "effect/http";
import { observeMcpClient, observeMcpPreparation } from "./McpPreparation";

const McpProtocols = {
  [McpProtocol.v2025_11_25.protocolVersion]: McpProtocol.v2025_11_25,
  [McpProtocol.v2026_07_28.protocolVersion]: McpProtocol.v2026_07_28,
};

const McpClientConfig = Config.all({
  url: Config.URL("MCP_SERVER_URL"),
  protocol: Config.Literals(
    Record.keys(McpProtocols),
    "MCP_PROTOCOL_VERSION",
  ).pipe(
    Config.withDefault(McpProtocol.v2026_07_28.protocolVersion),
    Config.map((version) => McpProtocols[version]),
  ),
  token: Config.option(Config.Redacted("MCP_AUTH_TOKEN")),
});

export const McpClientLayer = Layer.unwrap(
  Effect.gen(function* () {
    const { url, protocol, token } = yield* McpClientConfig;

    return McpClient.layerHttp({
      name: "{{stack:packageName}}",
      version: "0.0.0",
      url,
      protocol,
      headers: Option.match(token, {
        onNone: () => undefined,
        onSome: (token) => ({
          authorization: `Bearer ${Redacted.value(token)}`,
        }),
      }),
    }).pipe(observeMcpClient);
  }).pipe(
    observeMcpPreparation("connection/configure", () => "configuration"),
  ),
).pipe(Layer.provide(FetchHttpClient.layer));
