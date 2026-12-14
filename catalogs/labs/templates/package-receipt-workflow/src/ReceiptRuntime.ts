import { ReceiptWriteError } from "@repo/domain/Receipt";
import { Config, Duration, Effect, Layer } from "effect";
import { ClusterWorkflowEngine, SingleRunner } from "effect/cluster";
import { SqlClient } from "effect/sql";
import { ReceiptLayer, Receipts } from "./Receipt";

const ReceiptRunnerConfig = Config.all({
  // Poll storage within the shortest durable retry delay.
  entityMessagePollInterval: Config.Duration(
    "ENTITY_MESSAGE_POLL_INTERVAL",
  ).pipe(Config.withDefault(Duration.seconds(1))),
});

const SqlReceipts = Layer.effect(
  Receipts,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    yield* sql`CREATE TABLE IF NOT EXISTS workflow_receipts (id TEXT PRIMARY KEY)`;

    return {
      record: Effect.fn("SqlReceipts.record")((id) =>
        sql`INSERT INTO workflow_receipts (id) VALUES (${id}) ON CONFLICT (id) DO NOTHING`.pipe(
          Effect.asVoid,
          Effect.mapError(
            (cause) =>
              new ReceiptWriteError({
                id,
                cause,
                retryable: cause.isRetryable,
              }),
          ),
        ),
      ),
    };
  }),
);

const ReceiptRunner = Layer.unwrap(
  Effect.gen(function* () {
    const shardingConfig = yield* ReceiptRunnerConfig;

    return SingleRunner.layer({ runnerStorage: "memory", shardingConfig });
  }),
);

const DurableEngine = ClusterWorkflowEngine.layer.pipe(
  Layer.provide(ReceiptRunner),
);

export const ClusterReceiptLayer = ReceiptLayer.pipe(
  Layer.provideMerge(DurableEngine),
  Layer.provide(SqlReceipts),
);
