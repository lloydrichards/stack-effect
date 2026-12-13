{{stack:#if runtime=bun}}import { BunServices as PlatformServices } from "@effect/platform-bun";{{stack:/if}}{{stack:#if runtime=node}}import { NodeServices as PlatformServices } from "@effect/platform-node";{{stack:/if}}{{stack:#if runtime=deno}}import { DenoServices as PlatformServices } from "@effect/platform-deno";{{stack:/if}}
import { PgMigrator } from "@effect/sql-pg";
import { Effect, Layer{{stack:#if telemetryMetrics}}, Metric{{stack:/if}}{{stack:#if telemetryLogs}}, Predicate{{stack:/if}}, Path } from "effect";
import { PostgresLayer } from "./Database";

const MigrationsDirectory = Effect.gen(function* () {
  const path = yield* Path.Path;
  const modulePath = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.join(path.dirname(modulePath), "migrations");
});

{{stack:#if telemetryMetrics}}const migrationDuration = Metric.timer("db.migrations.duration", {
  attributes: { engine: "postgresql" },
});
const migrationFailures = Metric.counter("db.migrations.failures", {
  incremental: true,
  attributes: { engine: "postgresql" },
});
const appliedMigrations = Metric.counter("db.migrations.applied", {
  incremental: true,
  attributes: { engine: "postgresql" },
});

{{stack:/if}}export const MigrationsLayer = Layer.effectDiscard(
  Effect.gen(function* () {
    const directory = yield* MigrationsDirectory;
    return yield* PgMigrator.run({
      loader: PgMigrator.fromFileSystem(directory),
    });
  }){{stack:#if telemetryEnabled}}.pipe(
{{stack:/if}}{{stack:#if telemetryMetrics}}    Effect.trackDuration(migrationDuration),
    Effect.trackErrors(migrationFailures, () => 1),
    Effect.trackSuccesses(appliedMigrations, (applied) => applied.length),
{{stack:/if}}{{stack:#if telemetryLogs}}    Effect.tap((applied) =>
      Effect.logInfo("Database migrations finished").pipe(
        Effect.annotateLogs({ engine: "postgresql", applied: applied.length }),
      ),
    ),
    Effect.tapError((error) =>
      Effect.logWarning("Database migrations failed").pipe(
        Effect.annotateLogs({
          engine: "postgresql",
          reason: Predicate.isTagged(error, "MigrationError") ? error.kind : error._tag,
        }),
      ),
    ),
{{stack:/if}}{{stack:#if telemetryTraces}}    Effect.withSpan("PostgresMigrations.run"),
{{stack:/if}}{{stack:#if telemetryEnabled}}  ){{stack:/if}},
).pipe(Layer.provide(PlatformServices.layer));

export const MigratedDatabaseLayer = MigrationsLayer.pipe(
  Layer.provide(PostgresLayer),
  Layer.orDie,
);

export const DatabaseLayer = Layer.mergeAll(PostgresLayer, MigratedDatabaseLayer).pipe(
  Layer.satisfiesServicesType<never>(),
);
