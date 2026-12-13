// The Labs pilot pins Effect because PersistedQueue is still unstable.
import { SqliteLayer } from "@repo/db/Database";
import { SummaryRequested, type SummaryResult } from "@repo/domain/SummaryJob";
import {
  {{stack:#if telemetryEnabled}}Cause, Exit,{{stack:/if}}
  {{stack:#if telemetryMetrics}}Clock, Duration, Metric,{{stack:/if}}
  Effect,
  Layer,
  String,
} from "effect";
import { PersistedQueue } from "effect/persistence";
import { SqlClient } from "effect/sql";

const makeQueue = () =>
  PersistedQueue.make({ name: "text-summary", schema: SummaryRequested });

const QueueStoreLayer = PersistedQueue.layerStoreSql().pipe(
  Layer.provide(SqliteLayer),
);
const QueueLayer = PersistedQueue.layer.pipe(
  Layer.provide(QueueStoreLayer),
  Layer.provideMerge(SqliteLayer),
);

{{stack:#if telemetryMetrics}}const OfferCount = Metric.counter("summary_queue.offers", {
  description: "Queue offer calls, including deduplicated offers",
  incremental: true,
});
const ClaimWait = Metric.timer("summary_queue.claim_wait.duration", {
  description: "Time waiting for a queue delivery to reach its handler",
});
const WriteDuration = Metric.timer("summary_queue.result_write.duration", {
  description: "Time to write the result of a claimed queue delivery",
});

{{stack:/if}}{{stack:#if telemetryEnabled}}const outcomeOf = (exit: Exit.Exit<unknown, unknown>) => {
  if (Exit.isSuccess(exit)) return "success";
  return Cause.hasInterruptsOnly(exit.cause) ? "interrupted" : "failed";
};

{{stack:/if}}export const enqueueSummary = Effect.fn("SummaryQueue.enqueue")(
  function* (job: SummaryRequested) {
    const queue = yield* makeQueue();
    return yield* queue.offer(job, { id: job.jobId }){{stack:#if telemetryEnabled}}.pipe(
{{stack:/if}}{{stack:#if telemetryMetrics}}      Effect.onExit((exit) =>
        Metric.update(
          Metric.withAttributes(OfferCount, { outcome: outcomeOf(exit) }),
          1,
        ),
      ),
{{stack:/if}}{{stack:#if telemetryTraces}}      Effect.onExit((exit) =>
        Effect.annotateCurrentSpan({
          "summary_queue.offer.outcome": outcomeOf(exit),
        }),
      ),
{{stack:/if}}{{stack:#if telemetryLogs}}      Effect.onExit((exit) =>
        outcomeOf(exit) === "failed"
          ? Effect.logWarning("Summary queue offer failed")
          : Effect.void,
      ),
{{stack:/if}}{{stack:#if telemetryEnabled}}    ){{stack:/if}};
  },
{{stack:#if effectOxlint}}  // oxlint-disable-next-line effecttsgo/strict-effect-provide -- This standalone CLI invocation owns the queue and database scope.
{{stack:/if}}  Effect.provide(QueueLayer),
);

export const consumeSummary = Effect.fn("SummaryQueue.consume")(
  function* () {
    const queue = yield* makeQueue();
    const sql = yield* SqlClient.SqlClient;
    yield* sql`CREATE TABLE IF NOT EXISTS text_summary_results (
      job_id TEXT PRIMARY KEY,
      word_count INTEGER NOT NULL
    )`;

{{stack:#if telemetryMetrics}}    const waiting = yield* Clock.monotonicTimeNanos;
{{stack:/if}}    return yield* queue
      .take(
        Effect.fnUntraced(function* (job{{stack:#if telemetryEnabled}}, { attempts }{{stack:/if}}) {
{{stack:#if telemetryLogsOrMetrics}}          const attempt = attempts === 1 ? "initial" : "retry";
{{stack:/if}}{{stack:#if telemetryMetrics}}          const claimed = yield* Clock.monotonicTimeNanos;
          yield* Metric.update(
            Metric.withAttributes(ClaimWait, { attempt }),
            Duration.nanos(claimed - waiting),
          );
{{stack:/if}}{{stack:#if telemetryTraces}}          yield* Effect.annotateCurrentSpan({
            "summary_queue.attempt": attempts,
          });
{{stack:/if}}          const result: SummaryResult = {
            jobId: job.jobId,
            wordCount: String.split(job.text, /\s+/u).length,
          };
{{stack:#if telemetryMetrics}}          const writeStarted = yield* Clock.monotonicTimeNanos;
          const recordWriteDuration = Effect.fnUntraced(function* <E>(
            exit: Exit.Exit<unknown, E>,
          ) {
            const writeEnded = yield* Clock.monotonicTimeNanos;
            yield* Metric.update(
              Metric.withAttributes(WriteDuration, {
                attempt,
                outcome: outcomeOf(exit),
              }),
              Duration.nanos(writeEnded - writeStarted),
            );
          });
{{stack:/if}}          yield* sql`INSERT INTO text_summary_results (job_id, word_count)
          VALUES (${result.jobId}, ${result.wordCount})
          ON CONFLICT (job_id) DO UPDATE SET word_count = excluded.word_count`{{stack:#if telemetryEnabled}}.pipe(
{{stack:/if}}{{stack:#if telemetryMetrics}}            Effect.onExit(recordWriteDuration),
{{stack:/if}}{{stack:#if telemetryTraces}}            Effect.onExit((exit) =>
              Effect.annotateCurrentSpan({
                "summary_queue.result_write.outcome": outcomeOf(exit),
              }),
            ),
{{stack:/if}}{{stack:#if telemetryLogs}}            Effect.tapError((error) =>
              Effect.logWarning("Summary queue result write failed").pipe(
                Effect.annotateLogs({ attempt, reason: error.reason._tag }),
              ),
            ),
{{stack:/if}}{{stack:#if telemetryEnabled}}          ){{stack:/if}};
          return result;
        }),
      ){{stack:#if telemetryLogs}}
      .pipe(
        Effect.tapErrorTag("PersistedQueueError", () =>
          Effect.logWarning("Summary queue delivery failed"),
        ),
      ){{stack:/if}};
  },
{{stack:#if effectOxlint}}  // oxlint-disable-next-line effecttsgo/strict-effect-provide -- This standalone CLI invocation owns the queue and database scope.
{{stack:/if}}  Effect.provide(QueueLayer),
);
