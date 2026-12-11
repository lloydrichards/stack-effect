import { HelloGroup } from "@repo/domain/Api";
import { Config, Effect, Layer, {{stack:#if telemetryMetrics}}Metric, {{stack:/if}}Schema } from "effect";
import {
  HttpMiddleware,
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http";
import { RateLimiter } from "effect/persistence";

{{stack:#if telemetryMetrics}}const rejections = Metric.counter("hello.rate_limit.rejections", {
  incremental: true,
});

{{stack:/if}}const HelloLimit = Config.schema(
  Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  "HELLO_RATE_LIMIT",
).pipe(Config.withDefault(0));

export const HelloRateLimit = Layer.unwrap(
  Effect.gen(function* () {
    const limit = yield* HelloLimit;
    if (limit === 0) return Layer.empty;

    return HttpRouter.middleware(
      Effect.gen(function* () {
        const limiter = yield* RateLimiter.RateLimiter;
        const limitHello = HttpMiddleware.rateLimit({
          limiter,
          limit,
          window: "1 minute",
          key: () => "hello",
{{stack:#if telemetryLogsOrMetrics}}          exceededResponse: () =>
            Effect.gen(function* () {
{{stack:/if}}{{stack:#if telemetryMetrics}}              yield* Metric.update(rejections, 1);
{{stack:/if}}{{stack:#if telemetryLogs}}              yield* Effect.logInfo("Hello request rate-limited");
{{stack:/if}}{{stack:#if telemetryLogsOrMetrics}}              return HttpServerResponse.empty({ status: 429 });
            }),
{{stack:/if}}        });

        return (app) =>
          Effect.gen(function* () {
            const { method } = yield* HttpServerRequest.HttpServerRequest;
            const { route } = yield* HttpRouter.RouteContext;
            if (
              method !== "GET" ||
              route.path !== HelloGroup.endpoints.get.path
            ) {
              return yield* app;
            }

            return yield* limitHello(app).pipe(
              Effect.catchTag("RateLimiterError", (error) =>
                Effect.logError("Hello rate limiter failed", error).pipe(
                  Effect.as(HttpServerResponse.empty({ status: 503 })),
                ),
              ),
            );
          });
      }),
    ).layer.pipe(
      Layer.provide(RateLimiter.layer),
      Layer.provide(RateLimiter.layerStoreMemory),
    );
  }),
);
