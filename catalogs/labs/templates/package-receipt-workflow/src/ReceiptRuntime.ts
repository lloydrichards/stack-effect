// @effect-diagnostics unstableApiUsage:off This Labs example demonstrates Effect Workflow.
import { ReceiptWriteError } from "@repo/domain/Receipt";
import { Config, Duration, Effect, Layer } from "effect";
import { ClusterWorkflowEngine, SingleRunner } from "effect/cluster";
import { SqlClient } from "effect/sql";
import { ReceiptLayer, Receipts } from "./Receipt";

const SqlReceipts = Layer.effect(
  Receipts,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    yield* sql`CREATE TABLE IF NOT EXISTS workflow_receipts (id TEXT PRIMARY KEY)`;

    return {
      record: (id) =>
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
          Effect.withSpan("SqlReceipts.record"),
        ),
    };
  }),
);

const ReceiptRunner = Layer.unwrap(
  Config.Duration("ENTITY_MESSAGE_POLL_INTERVAL").pipe(
    // Poll storage within the shortest durable retry delay.
    Config.withDefault(Duration.seconds(1)),
    Config.map((entityMessagePollInterval) =>
      SingleRunner.layer({
        runnerStorage: "memory",
        shardingConfig: { entityMessagePollInterval },
      }),
    ),
  ),
);

const DurableEngine = ClusterWorkflowEngine.layer.pipe(
  Layer.provide(ReceiptRunner),
);

export const ClusterReceiptLayer = ReceiptLayer.pipe(
  Layer.provideMerge(DurableEngine),
  Layer.provide(SqlReceipts),
);
