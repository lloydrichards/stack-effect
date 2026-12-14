import { HelloGroup } from "@repo/domain/Api";
import { Config, Effect, Layer, {{stack:#if telemetryMetrics}}Metric, {{stack:/if}}Schema } from "effect";
import {
  HttpMiddleware,
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http";
import { RateLimiter } from "effect/persistence";

const HelloRateLimitConfig = Config.all({
  limit: Config.schema(
    Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
    "HELLO_RATE_LIMIT",
  ).pipe(Config.withDefault(0)),
});

{{stack:#if telemetryMetrics}}const limitDecisions = Metric.counter("hello.rate_limit.decisions", {
  description: "Decisions made by the Hello rate limiter",
  incremental: true,
});

const allowed = limitDecisions.pipe(
  Metric.withAttributes({ outcome: "allowed" }),
);

const rejected = limitDecisions.pipe(
  Metric.withAttributes({ outcome: "rejected" }),
);

const failed = limitDecisions.pipe(Metric.withAttributes({ outcome: "error" }));

{{stack:/if}}{{stack:#if telemetryEnabled}}const quotaExceeded = Effect.gen(function* () {
  {{stack:/if}}{{stack:#if telemetryMetrics}}yield* Metric.update(rejected, 1);
  {{stack:/if}}{{stack:#if telemetryTraces}}yield* Effect.annotateCurrentSpan("hello.rate_limit.outcome", "rejected");
  {{stack:/if}}{{stack:#if telemetryLogs}}yield* Effect.logInfo("Hello request rate-limited").pipe(
    Effect.annotateLogs({ "hello.rate_limit.outcome": "rejected" }),
  );

  {{stack:/if}}{{stack:#if telemetryEnabled}}return HttpServerResponse.empty({ status: 429 });
});

{{stack:/if}}const handleLimiterError = Effect.fnUntraced(function* (
  error: RateLimiter.RateLimiterError,
) {
  {{stack:#if telemetryMetrics}}yield* Metric.update(failed, 1);
  {{stack:/if}}{{stack:#if telemetryTraces}}yield* Effect.annotateCurrentSpan("hello.rate_limit.outcome", "error");
  {{stack:/if}}yield* Effect.logError("Hello rate limiter failed", error);

  return HttpServerResponse.empty({ status: 503 });
});

export const HelloRateLimit = Layer.unwrap(
  Effect.gen(function* () {
    const { limit } = yield* HelloRateLimitConfig;

    if (limit === 0) return Layer.empty;

    return HttpRouter.middleware(
      Effect.gen(function* () {
        const limiter = yield* RateLimiter.RateLimiter;

        const limitHello = HttpMiddleware.rateLimit({
          limiter,
          limit,
          window: "1 minute",
          key: () => "hello",{{stack:#if telemetryEnabled}}
          exceededResponse: () => quotaExceeded,{{stack:/if}}
        });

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

            return yield* limitHello({{stack:#if telemetryMetrics}}Effect.andThen(Metric.update(allowed, 1), {{stack:/if}}app{{stack:#if telemetryMetrics}}){{stack:/if}}).pipe(
              Effect.catchTag("RateLimiterError", handleLimiterError),
            );
          });
      }),
    ).layer.pipe(
      Layer.provide(RateLimiter.layer),
      Layer.provide(RateLimiter.layerStoreMemory),
    );
  }),
);
