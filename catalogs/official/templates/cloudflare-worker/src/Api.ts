import { HealthGroup, HelloGroup } from "@repo/domain/Api";
import { Effect, Layer } from "effect";
import { HttpRouter } from "effect/http";
import { HttpApi, HttpApiBuilder } from "effect/http-api";
import { HelloRateLimit } from "./HelloRateLimit";

const Api = HttpApi.make("WorkerApi").add(HealthGroup).add(HelloGroup);

const HealthHandlers = HttpApiBuilder.group(Api, "health", (handlers) =>
  handlers.handle("get", () => Effect.succeed("Hello Effect!")),
);

const HelloHandlers = HttpApiBuilder.group(Api, "hello", (handlers) =>
  handlers.handle("get", () => Effect.succeed({ message: "Hello Effect!" })),
);

// These public read-only endpoints send no cookies.
export const ApiRoutes = HttpApiBuilder.layer(Api).pipe(
  Layer.provide([HealthHandlers, HelloHandlers]),
  Layer.provide(HelloRateLimit),
  Layer.provide(
    HttpRouter.cors({
      allowedOrigins: ["*"],
      allowedMethods: ["GET", "OPTIONS"],
      allowedHeaders: ["Content-Type", "b3", "traceparent", "tracestate"],
      exposedHeaders: ["Retry-After"],
    }),
  ),
);
