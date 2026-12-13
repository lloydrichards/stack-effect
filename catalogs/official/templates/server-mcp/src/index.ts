{{stack:#if runtime=bun}}import { BunHttpServer, BunRuntime } from "@effect/platform-bun";{{stack:/if}}{{stack:#if runtime=deno}}import { DenoHttpServer, DenoRuntime } from "@effect/platform-deno";{{stack:/if}}{{stack:#if runtime=node}}import { NodeHttpServer, NodeRuntime } from "@effect/platform-node";
// @effect-diagnostics-next-line nodeBuiltinImport:off
import { createServer } from "node:http"; // oxlint-disable-line effecttsgo/node-builtin-import -- NodeHttpServer.layerConfig requires the Node server factory.{{stack:/if}}
import { Array as Arr, Config, Effect, Layer, Option, Schema, String as Str } from "effect";
import { McpProtocol, McpServer } from "effect/ai";
import { HttpRouter, HttpServer } from "effect/http";
{{stack:#if telemetryMetrics}}import { McpOperationMetrics } from "./observability/McpOperationMetrics";
{{stack:/if}}

export const McpServerConfig = Config.all({
  port: Config.Number("MCP_PORT").pipe(Config.withDefault(9009)),
  hostname: Config.String("MCP_HOST").pipe(Config.withDefault("0.0.0.0")),
  maxSessions: Config.schema(
    Schema.Int.check(Schema.isGreaterThan(0)),
    "MCP_MAX_SESSIONS",
  ).pipe(Config.option),
  allowedOrigins: Config.String("MCP_ALLOWED_ORIGINS").pipe(
    Config.withDefault("http://localhost:3000"),
  ),
});

// NOTE: Modules append their MCP registrations to this layer.
const McpCapabilities = Layer.mergeAll(Layer.empty).pipe(
  Layer.satisfiesServicesType<McpServer.McpServer>(),
);

const main = Effect.gen(function* () {
  const config = yield* McpServerConfig;
  const allowedOrigins = Arr.map(Str.split(config.allowedOrigins, ","), Str.trim);

  yield* Effect.logInfo("Starting MCP server at /mcp");

  return McpServer.layerHttp({
    name: "Stack Effect MCP Server",
    version: "0.1.0",
    path: "/mcp",
    protocols: [
      McpProtocol.v2026_07_28,
      McpProtocol.v2025_11_25,
      McpProtocol.v2025_06_18,
    ],
    allowedOrigins,
    maxSessions: Option.getOrUndefined(config.maxSessions),
    registrations: McpCapabilities{{stack:#if telemetryMetrics}}.pipe(Layer.provide(McpOperationMetrics)){{stack:/if}},
  }).pipe(
    HttpRouter.serve,
    HttpServer.withLogAddress,
    Layer.provide({{stack:#if runtime=bun}}BunHttpServer.layerConfig(McpServerConfig){{stack:/if}}{{stack:#if runtime=node}}NodeHttpServer.layerConfig(createServer, McpServerConfig){{stack:/if}}{{stack:#if runtime=deno}}DenoHttpServer.layerConfig(McpServerConfig){{stack:/if}}),
  );
}).pipe(
  Layer.unwrap,
  Layer.launch,
  Effect.satisfiesServicesType<never>(),
);

{{stack:#if runtime=bun}}BunRuntime{{stack:/if}}{{stack:#if runtime=node}}NodeRuntime{{stack:/if}}{{stack:#if runtime=deno}}DenoRuntime{{stack:/if}}.runMain(main);
