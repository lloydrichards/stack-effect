{{stack:#if runtime=bun}}import { BunHttpServer, BunRuntime } from "@effect/platform-bun";{{stack:/if}}{{stack:#if runtime=deno}}import { DenoHttpServer, DenoRuntime } from "@effect/platform-deno";{{stack:/if}}{{stack:#if runtime=node}}import { NodeHttpServer, NodeRuntime } from "@effect/platform-node";
// @effect-diagnostics-next-line nodeBuiltinImport:off
import { createServer } from "node:http"; // oxlint-disable-line effecttsgo/node-builtin-import -- NodeHttpServer.layerConfig requires the Node server factory.{{stack:/if}}
import { Api } from "@repo/domain/Api";
import { Array as Arr, Effect, Layer, String as Str } from "effect";
import { ServerConfig } from "./ServerConfig";
import { HttpRouter, HttpServer } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { HealthHandlers } from "./api/Health";
import { HelloHandlers } from "./api/Hello";
import { HelloRateLimit } from "./api/HelloRateLimit";

const ApiRouter = HttpApiBuilder.layer(Api).pipe(
  Layer.provide([HealthHandlers, HelloHandlers]),
  Layer.provide(HelloRateLimit),
);

// NOTE: Modules append additional routers through Layer.mergeAll.
const RouterDependencies = Layer.mergeAll(Layer.empty);
const AllRouters = Layer.mergeAll(ApiRouter);

// NOTE: Modules append additional server layers through Layer.mergeAll.
const ServerLayers = Layer.mergeAll({{stack:#if runtime=bun}}BunHttpServer.layerConfig(ServerConfig){{stack:/if}}{{stack:#if runtime=node}}NodeHttpServer.layerConfig(createServer, ServerConfig){{stack:/if}}{{stack:#if runtime=deno}}DenoHttpServer.layerConfig(ServerConfig){{stack:/if}});

const main = Effect.gen(function* () {
  const config = yield* ServerConfig;
  const allowedOrigins = Arr.map(Str.split(config.allowedOrigins, ","), Str.trim);

  yield* Effect.logInfo("CORS allowed origins").pipe(
    Effect.annotateLogs({ allowedOrigins }),
  );

  const CorsRouters = AllRouters.pipe(
    Layer.provide(
      HttpRouter.cors({
        allowedOrigins,
        allowedMethods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization", "B3", "traceparent"],
        exposedHeaders: ["Retry-After"],
        credentials: true,
      }),
    ),
  );

  return HttpRouter.serve(CorsRouters).pipe(
    HttpServer.withLogAddress,
    Layer.provide(RouterDependencies),
    Layer.provide(ServerLayers),
  );
}).pipe(Layer.unwrap, Layer.launch);

{{stack:#if runtime=bun}}BunRuntime{{stack:/if}}{{stack:#if runtime=node}}NodeRuntime{{stack:/if}}{{stack:#if runtime=deno}}DenoRuntime{{stack:/if}}.runMain(main);
