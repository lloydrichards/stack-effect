// @effect-diagnostics unstableApiUsage:off The catalog pins Effect for its rate limiter API.
import { HelloGroup } from "@repo/domain/Api";
import { Config, Effect, Layer, Schema } from "effect";
import {
  HttpMiddleware,
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http";
import { RateLimiter } from "effect/persistence";

const HelloLimit = Config.schema(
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
