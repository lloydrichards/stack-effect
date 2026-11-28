// @effect-diagnostics unstableApiUsage:off This Labs example demonstrates Effect Cluster.
{{stack:#if runtime=bun}}import { BunFileSystem, BunPath } from "@effect/platform-bun";{{stack:/if}}{{stack:#if runtime=node}}import { NodeFileSystem, NodePath } from "@effect/platform-node";{{stack:/if}}{{stack:#if runtime=deno}}import { DenoFileSystem, DenoPath } from "@effect/platform-deno";{{stack:/if}}
import { SqliteClient } from "{{stack:#if runtime=bun}}@effect/sql-sqlite-bun{{stack:/if}}{{stack:#if runtime=node}}@effect/sql-sqlite-node{{stack:/if}}{{stack:#if runtime=deno}}@effect/sql-sqlite-node{{stack:/if}}";
import { Config, Effect, FileSystem, Layer, Path } from "effect";
import { SingleRunner } from "effect/cluster";
import { Digest } from "effect/crypto";
import { CounterEntityLayer } from "./Counter";

const counterClusterConfig = Config.all({
  filename: Config.String("CLUSTER_DATABASE_FILE").pipe(
    Config.withDefault(".cache/cluster-counter.sqlite"),
  ),
});

const ClusterSqliteLayer = Layer.unwrap(
  Effect.gen(function* () {
    const { filename } = yield* counterClusterConfig;

    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    yield* fs.makeDirectory(path.dirname(filename), { recursive: true });

    return SqliteClient.layer({ filename });
  }),
).pipe(Layer.provide([{{stack:#if runtime=bun}}BunFileSystem.layer, BunPath.layer{{stack:/if}}{{stack:#if runtime=node}}NodeFileSystem.layer, NodePath.layer{{stack:/if}}{{stack:#if runtime=deno}}DenoFileSystem.layer, DenoPath.layer{{stack:/if}}]));

const RunnerLayer = SingleRunner.layer().pipe(
  Layer.provide([ClusterSqliteLayer, Digest.layerWebCrypto]),
);

// Register additional entity layers here to share this server's runner.
export const ClusterLayer = CounterEntityLayer.pipe(
  Layer.provideMerge(RunnerLayer),
);
