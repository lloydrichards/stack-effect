import { Config, Effect, Layer, Option, Redacted } from "effect";
import { McpClient, McpProtocol } from "effect/ai";
import { FetchHttpClient } from "effect/http";
{{stack:#if telemetryEnabled}}import { mcpClientFailure, observeMcpPreparation } from "./McpPreparation";
{{stack:/if}}

export const McpClientLayer = Layer.unwrap(
  Effect.gen(function* () {
    const url = yield* Config.URL("MCP_SERVER_URL");
    const protocolVersion = yield* Config.Literals(
      ["2025-11-25", "2026-07-28"],
      "MCP_PROTOCOL_VERSION",
    ).pipe(Config.withDefault("2026-07-28"));
    const token = yield* Config.option(Config.Redacted("MCP_AUTH_TOKEN"));

    return McpClient.layerHttp({
      name: "{{stack:packageName}}",
      version: "0.0.0",
      url,
      protocol:
        protocolVersion === "2025-11-25"
          ? McpProtocol.v2025_11_25
          : McpProtocol.v2026_07_28,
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
