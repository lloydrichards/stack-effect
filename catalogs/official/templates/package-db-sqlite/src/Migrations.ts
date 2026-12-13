{{stack:#if runtime=bun}}import { BunFileSystem, BunPath } from "@effect/platform-bun";
import { SqliteMigrator } from "@effect/sql-sqlite-bun";{{stack:/if}}{{stack:#if runtime=node}}import { NodeFileSystem, NodePath } from "@effect/platform-node";
import { SqliteMigrator } from "@effect/sql-sqlite-node";{{stack:/if}}{{stack:#if runtime=deno}}import { DenoFileSystem, DenoPath } from "@effect/platform-deno";
import { SqliteMigrator } from "@effect/sql-sqlite-node";{{stack:/if}}
import { Effect, Layer{{stack:#if telemetryMetrics}}, Metric{{stack:/if}}{{stack:#if telemetryLogs}}, Predicate{{stack:/if}} } from "effect";
import { SqliteLayer } from "./Database";
import { makeMigrationsDirectoryConfig, MigrationsDirectorySetting, resolveMigrationsDirectory } from "./RuntimePaths";

const targetPath = {{stack:targetPathJson}};

const migrationsPath = `${targetPath}/src/migrations`;
const platform = Layer.mergeAll({{stack:#if runtime=bun}}BunFileSystem.layer, BunPath.layer{{stack:/if}}{{stack:#if runtime=node}}NodeFileSystem.layer, NodePath.layer{{stack:/if}}{{stack:#if runtime=deno}}DenoFileSystem.layer, DenoPath.layer{{stack:/if}});

export const MigrationsDirectoryConfig = makeMigrationsDirectoryConfig(new URL(import.meta.url), migrationsPath, platform);

{{stack:#if telemetryMetrics}}const migrationDuration = Metric.timer("db.migrations.duration", {
  attributes: { engine: "sqlite" },
});
const migrationFailures = Metric.counter("db.migrations.failures", {
  incremental: true,
  attributes: { engine: "sqlite" },
});
const appliedMigrations = Metric.counter("db.migrations.applied", {
  incremental: true,
  attributes: { engine: "sqlite" },
});

{{stack:/if}}export const MigrationsLayer = Layer.effectDiscard(
  Effect.gen(function* () {
    const configuredDirectory = yield* MigrationsDirectorySetting;
    const directory = yield* resolveMigrationsDirectory(
      new URL(import.meta.url),
      migrationsPath,
      configuredDirectory,
    );
    return yield* SqliteMigrator.run({
      loader: SqliteMigrator.fromFileSystem(directory),
    });
  }){{stack:#if telemetryEnabled}}.pipe(
{{stack:/if}}{{stack:#if telemetryMetrics}}    Effect.trackDuration(migrationDuration),
    Effect.trackErrors(migrationFailures, () => 1),
    Effect.trackSuccesses(appliedMigrations, (applied) => applied.length),
{{stack:/if}}{{stack:#if telemetryLogs}}    Effect.tap((applied) =>
      Effect.logInfo("Database migrations finished").pipe(
        Effect.annotateLogs({ engine: "sqlite", applied: applied.length }),
      ),
    ),
    Effect.tapError((error) =>
      Effect.logWarning("Database migrations failed").pipe(
        Effect.annotateLogs({
          engine: "sqlite",
          reason: Predicate.isTagged(error, "MigrationError") ? error.kind : error._tag,
        }),
      ),
    ),
{{stack:/if}}{{stack:#if telemetryTraces}}    Effect.withSpan("SqliteMigrations.run"),
{{stack:/if}}{{stack:#if telemetryEnabled}}  ){{stack:/if}},
).pipe(Layer.provide(platform));

export const MigratedDatabaseLayer = MigrationsLayer.pipe(
  Layer.provide(SqliteLayer),
  Layer.orDie,
);

export const DatabaseLayer = Layer.mergeAll(SqliteLayer, MigratedDatabaseLayer);
