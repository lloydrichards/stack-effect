{{stack:#if runtime=bun}}import { BunFileSystem, BunPath } from "@effect/platform-bun";
import { SqliteMigrator } from "@effect/sql-sqlite-bun";{{stack:/if}}{{stack:#if runtime=node}}import { NodeFileSystem, NodePath } from "@effect/platform-node";
import { SqliteMigrator } from "@effect/sql-sqlite-node";{{stack:/if}}{{stack:#if runtime=deno}}import { DenoFileSystem, DenoPath } from "@effect/platform-deno";
import { SqliteMigrator } from "@effect/sql-sqlite-node";{{stack:/if}}
import { type Config, Effect, Layer } from "effect";
import { SqliteLayer } from "./Database";
import { makeMigrationsDirectoryConfig } from "./RuntimePaths";

const targetPath = {{stack:targetPathJson}};

export const MigrationsDirectoryConfig: Config.Config<string> = makeMigrationsDirectoryConfig(
  new URL(import.meta.url),
  `${targetPath}/src/migrations`,
  Layer.mergeAll({{stack:#if runtime=bun}}BunFileSystem.layer, BunPath.layer{{stack:/if}}{{stack:#if runtime=node}}NodeFileSystem.layer, NodePath.layer{{stack:/if}}{{stack:#if runtime=deno}}DenoFileSystem.layer, DenoPath.layer{{stack:/if}}),
);

export const MigrationsLayer = Layer.unwrap(
  Effect.gen(function* () {
    const directory = yield* MigrationsDirectoryConfig;
    return SqliteMigrator.layer({
      loader: SqliteMigrator.fromFileSystem(directory),
    });
  }),
).pipe(Layer.provide({{stack:#if runtime=bun}}[BunFileSystem.layer, BunPath.layer]{{stack:/if}}{{stack:#if runtime=node}}[NodeFileSystem.layer, NodePath.layer]{{stack:/if}}{{stack:#if runtime=deno}}[DenoFileSystem.layer, DenoPath.layer]{{stack:/if}}));

export const MigratedDatabaseLayer = MigrationsLayer.pipe(
  Layer.provide(SqliteLayer),
  Layer.orDie,
);

export const DatabaseLayer = Layer.mergeAll(SqliteLayer, MigratedDatabaseLayer);
