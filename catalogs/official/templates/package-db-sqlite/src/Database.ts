{{stack:#if runtime=node}}/// <reference types="node" />
{{stack:/if}}{{stack:#if runtime=deno}}import "./DenoSqliteCompat";{{stack:/if}}{{stack:#if runtime=bun}}import { BunFileSystem, BunPath } from "@effect/platform-bun";
import { SqliteClient } from "@effect/sql-sqlite-bun";{{stack:/if}}{{stack:#if runtime=node}}import { NodeFileSystem, NodePath } from "@effect/platform-node";
import { SqliteClient } from "@effect/sql-sqlite-node";{{stack:/if}}{{stack:#if runtime=deno}}import { DenoFileSystem, DenoPath } from "@effect/platform-deno";
import { SqliteClient } from "@effect/sql-sqlite-node";{{stack:/if}}
import { Effect, FileSystem, Layer, Path, String } from "effect";
import { makeDatabaseConfig } from "./RuntimePaths";

export const DatabaseConfig = makeDatabaseConfig(
  new URL(import.meta.url),
  {{stack:targetPathJson}},
  Layer.mergeAll({{stack:#if runtime=bun}}BunFileSystem.layer, BunPath.layer{{stack:/if}}{{stack:#if runtime=node}}NodeFileSystem.layer, NodePath.layer{{stack:/if}}{{stack:#if runtime=deno}}DenoFileSystem.layer, DenoPath.layer{{stack:/if}}),
);

const ensureDatabaseDirectory = (filename: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const directory = path.dirname(filename);

    if (directory !== "." && directory !== "") {
      yield* fs.makeDirectory(directory, { recursive: true });
    }
  });

export const SqliteLayer = Layer.unwrap(
  Effect.gen(function* () {
    const config = yield* DatabaseConfig;
    yield* ensureDatabaseDirectory(config.filename);

    return SqliteClient.layer({
      filename: config.filename,
      transformQueryNames: String.camelToSnake,
      transformResultNames: String.snakeToCamel,
    });
  }),
).pipe(Layer.provide({{stack:#if runtime=bun}}[BunFileSystem.layer, BunPath.layer]{{stack:/if}}{{stack:#if runtime=node}}[NodeFileSystem.layer, NodePath.layer]{{stack:/if}}{{stack:#if runtime=deno}}[DenoFileSystem.layer, DenoPath.layer]{{stack:/if}}));
