{{stack:#if runtime=bun}}import { BunServices as PlatformServices } from "@effect/platform-bun";{{stack:/if}}{{stack:#if runtime=node}}import { NodeServices as PlatformServices } from "@effect/platform-node";{{stack:/if}}{{stack:#if runtime=deno}}import { DenoServices as PlatformServices } from "@effect/platform-deno";{{stack:/if}}
import { PgClient } from "@effect/sql-pg";
import { Config, Layer, Redacted, String{{stack:#if telemetryMetrics}}, Effect, Metric{{stack:/if}} } from "effect";

export const DatabaseConfig = Config.all({
  url: Config.Redacted("DATABASE_URL").pipe(
    Config.withDefault(
      Redacted.make(
        "postgres://stack_effect:stack_effect@localhost:5432/stack_effect",
      ),
    ),
  ),
  maxConnections: Config.Int("DATABASE_MAX_CONNECTIONS").pipe(
    Config.withDefault(10),
  ),
});

{{stack:#if telemetryMetrics}}const poolConnections = Metric.gauge("postgres.pool.connections", {
  attributes: { "db.pool.name": "{{stack:packageName}}" },
});
const pendingRequests = Metric.gauge("postgres.pool.pending_requests", {
  attributes: { "db.pool.name": "{{stack:packageName}}" },
});

const PostgresPoolMetrics = Layer.effectDiscard(
  Effect.gen(function* () {
    const client = yield* PgClient.PgClient;
    const sample = Effect.gen(function* () {
      const stats = yield* client.poolStats;
      yield* Effect.forEach(
        ["idle", "used", "acquiring", "max"] as const,
        (state) =>
          Metric.update(
            Metric.withAttributes(poolConnections, { state }),
            stats[state],
          ),
        { discard: true },
      );
      yield* Metric.update(pendingRequests, stats.pending);
    });

    yield* sample;
    yield* sample.pipe(
      Effect.delay("5 seconds"),
      Effect.forever,
      Effect.forkScoped,
    );
  }),
);

{{stack:/if}}export const PostgresLayer = PgClient.layerConfig({
  url: DatabaseConfig.pipe(Config.map((config) => config.url)),
  maxConnections: DatabaseConfig.pipe(
    Config.map((config) => config.maxConnections),
  ),
  transformQueryNames: Config.succeed(String.camelToSnake),
  transformResultNames: Config.succeed(String.snakeToCamel),
}).pipe(
  Layer.provide(PlatformServices.layer),
{{stack:#if telemetryMetrics}}  (client) => PostgresPoolMetrics.pipe(Layer.provideMerge(client)),
{{stack:/if}}  Layer.satisfiesServicesType<never>(),
);
