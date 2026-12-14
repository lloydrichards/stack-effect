{{stack:#if runtime=bun}}import { BunServices as PlatformServices } from "@effect/platform-bun";{{stack:/if}}{{stack:#if runtime=node}}import { NodeServices as PlatformServices } from "@effect/platform-node";{{stack:/if}}{{stack:#if runtime=deno}}import { DenoServices as PlatformServices } from "@effect/platform-deno";{{stack:/if}}
import { PgMigrator } from "@effect/sql-pg";
import { Effect, Layer, Path } from "effect";
import { PostgresLayer } from "./Database";
{{stack:#if telemetryEnabled}}import { observeMigrations } from "./internal/MigrationTelemetry";
{{stack:/if}}
const MigrationsDirectory = Effect.gen(function* () {
  const path = yield* Path.Path;
  const modulePath = yield* path.fromFileUrl(new URL(import.meta.url));

  return path.join(path.dirname(modulePath), "migrations");
});

export const MigrationsLayer = Layer.effectDiscard(
  Effect.gen(function* () {
    const directory = yield* MigrationsDirectory;

    return yield* PgMigrator.run({
      loader: PgMigrator.fromFileSystem(directory),
    });
  }){{stack:#if telemetryEnabled}}.pipe(observeMigrations("postgresql")){{stack:/if}},
).pipe(Layer.provide(PlatformServices.layer));

export const MigratedDatabaseLayer = MigrationsLayer.pipe(
  Layer.provide(PostgresLayer),
  Layer.orDie,
);

export const DatabaseLayer = Layer.mergeAll(PostgresLayer, MigratedDatabaseLayer).pipe(
  Layer.satisfiesServicesType<never>(),
);
