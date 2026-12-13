import { Config, Effect, Layer, Option, Record, Redacted } from "effect";
import { McpClient, McpProtocol } from "effect/ai";
import { FetchHttpClient } from "effect/http";
{{stack:#if telemetryEnabled}}import { mcpClientFailure, observeMcpPreparation } from "./McpPreparation";
{{stack:/if}}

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
    }){{stack:#if telemetryEnabled}}.pipe((client) =>
      Layer.effectContext(
        Layer.build(client).pipe(
          observeMcpPreparation("connection/initialize", mcpClientFailure),
{{stack:/if}}{{stack:#if telemetryTraces}}          // Keep the server's error text out of the span, then replay the error.
          Effect.exit,
          Effect.withSpan("McpClient.initialize"),
          Effect.flatten,
{{stack:/if}}{{stack:#if telemetryEnabled}}        ),
      ),
    ){{stack:/if}};
  }){{stack:#if telemetryEnabled}}.pipe(
    observeMcpPreparation("connection/configure", () => "configuration"),
{{stack:/if}}{{stack:#if telemetryTraces}}    Effect.withSpan("McpClient.configure"),
{{stack:/if}}{{stack:#if telemetryEnabled}}  ){{stack:/if}},
).pipe(Layer.provide(FetchHttpClient.layer));
