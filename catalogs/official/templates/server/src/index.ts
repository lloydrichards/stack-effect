{{stack:#if runtime=bun}}import { BunHttpServer, BunRuntime } from "@effect/platform-bun";{{stack:/if}}{{stack:#if runtime=deno}}import { DenoHttpServer, DenoRuntime } from "@effect/platform-deno";{{stack:/if}}{{stack:#if runtime=node}}import { NodeHttpServer, NodeRuntime } from "@effect/platform-node";
// @effect-diagnostics-next-line nodeBuiltinImport:off
import { createServer } from "node:http"; // oxlint-disable-line effecttsgo/node-builtin-import -- NodeHttpServer.layerConfig requires the Node server factory.{{stack:/if}}
import { Api } from "@repo/domain/Api";
import { Array as Arr, Effect, Layer, String as Str{{stack:#if telemetryMetrics}}, Clock, Duration, Exit, Metric, Option{{stack:/if}} } from "effect";
import { ServerConfig } from "./ServerConfig";
import { HttpRouter, HttpServer{{stack:#if telemetryMetrics}}, HttpMethod, HttpMiddleware, HttpServerError, HttpServerRequest{{stack:/if}} } from "effect/http";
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

{{stack:#if telemetryMetrics}}const httpRequests = Metric.counter("http.server.requests", {
  incremental: true,
});
const httpRequestDuration = Metric.timer("http.server.response.duration");

const httpMetrics = HttpMiddleware.make((app) =>
  Effect.gen(function* () {
    const { method } = yield* HttpServerRequest.HttpServerRequest;
    const started = yield* Clock.monotonicTimeNanos;

    return yield* app.pipe(
      Effect.onExit(
        Effect.fnUntraced(function* (exit) {
          const matched = yield* Effect.serviceOption(HttpRouter.RouteContext);
          const status = Exit.isSuccess(exit)
            ? exit.value.status
            : HttpServerError.causeResponseStripped(exit.cause)[0].status;
          const attributes = {
            "http.request.method": HttpMethod.isHttpMethod(method)
              ? method
              : "_OTHER",
            "http.route": Option.isSome(matched)
              ? matched.value.route.path
              : "unmatched",
            "http.response.status_code": String(status),
          };
          // The request scope waits for streamed response bodies to finish.
          yield* Effect.addFinalizer(
            Effect.fnUntraced(function* () {
              const finished = yield* Clock.monotonicTimeNanos;
              yield* Metric.update(
                Metric.withAttributes(httpRequests, attributes),
                1,
              );
              yield* Metric.update(
                Metric.withAttributes(httpRequestDuration, attributes),
                Duration.nanos(finished - started),
              );
            }),
          );
        }),
      ),
    );
  }),
);

{{stack:/if}}const main = Effect.gen(function* () {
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

  return HttpRouter.serve(CorsRouters{{stack:#if telemetryMetrics}}, { middleware: httpMetrics }{{stack:/if}}).pipe(
    HttpServer.withLogAddress,
    Layer.provide(RouterDependencies),
    Layer.provide(ServerLayers),
  );
}).pipe(Layer.unwrap, Layer.launch{{stack:#if telemetryMetrics}}, Metric.enableRuntimeMetrics{{stack:/if}});

{{stack:#if runtime=bun}}BunRuntime{{stack:/if}}{{stack:#if runtime=node}}NodeRuntime{{stack:/if}}{{stack:#if runtime=deno}}DenoRuntime{{stack:/if}}.runMain(main);
