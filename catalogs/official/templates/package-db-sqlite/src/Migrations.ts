{{stack:#if runtime=bun}}import { BunFileSystem, BunPath } from "@effect/platform-bun";
import { SqliteMigrator } from "@effect/sql-sqlite-bun";{{stack:/if}}{{stack:#if runtime=node}}import { NodeFileSystem, NodePath } from "@effect/platform-node";
import { SqliteMigrator } from "@effect/sql-sqlite-node";{{stack:/if}}{{stack:#if runtime=deno}}import { DenoFileSystem, DenoPath } from "@effect/platform-deno";
import { SqliteMigrator } from "@effect/sql-sqlite-node";{{stack:/if}}
import { Effect, Layer } from "effect";
import { SqliteLayer } from "./Database";
{{stack:#if telemetryEnabled}}import { observeMigrations } from "./internal/MigrationTelemetry";
{{stack:/if}}import { makeMigrationsDirectoryConfig, MigrationsDirectorySetting, resolveMigrationsDirectory } from "./RuntimePaths";

const targetPath = {{stack:targetPathJson}};

const migrationsPath = `${targetPath}/src/migrations`;
const platform = Layer.mergeAll({{stack:#if runtime=bun}}BunFileSystem.layer, BunPath.layer{{stack:/if}}{{stack:#if runtime=node}}NodeFileSystem.layer, NodePath.layer{{stack:/if}}{{stack:#if runtime=deno}}DenoFileSystem.layer, DenoPath.layer{{stack:/if}});

export const MigrationsDirectoryConfig = makeMigrationsDirectoryConfig(new URL(import.meta.url), migrationsPath, platform);

export const MigrationsLayer = Layer.effectDiscard(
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
  }){{stack:#if telemetryEnabled}}.pipe(observeMigrations("sqlite")){{stack:/if}},
).pipe(Layer.provide(platform));

export const MigratedDatabaseLayer = MigrationsLayer.pipe(
  Layer.provide(SqliteLayer),
  Layer.orDie,
);

export const DatabaseLayer = Layer.mergeAll(SqliteLayer, MigratedDatabaseLayer);
