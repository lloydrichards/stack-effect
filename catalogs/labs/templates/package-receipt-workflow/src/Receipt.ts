import { ReceiptId, ReceiptWriteError } from "@repo/domain/Receipt";
import {
  Console,
  Context,
  Duration,
  Effect,
  Layer,
  {{stack:#if telemetryMetrics}}Metric,{{stack:/if}}
  Schedule,
} from "effect";
import { Activity, DurableClock, Workflow } from "effect/workflow";

export class Receipts extends Context.Service<
  Receipts,
  { readonly record: (id: ReceiptId) => Effect.Effect<void, ReceiptWriteError> }
>()("example/Receipts") {}

export const Receipt = Workflow.make("Receipt", {
  payload: { id: ReceiptId },
  idempotencyKey: ({ id }) => id,
  success: ReceiptId,
  error: ReceiptWriteError,
});

{{stack:#if telemetryMetrics}}const ReceiptWriteAttempts = Metric.counter("receipt.write.attempts", {
  description: "Receipt write activity executions",
  incremental: true,
});
const ReceiptWorkflowOutcomes = Metric.counter("receipt.workflow.outcomes", {
  description: "Receipt workflows that reached a terminal business outcome",
  incremental: true,
});

{{stack:/if}}{{stack:#if telemetryEnabled}}const recordOutcome = (error?: ReceiptWriteError) => {
  const outcome = error === undefined ? "confirmed" : "write_failed";
  return Activity.make({
    name: "RecordReceiptOutcome",
    execute: Effect.void.pipe(
{{stack:/if}}{{stack:#if telemetryMetrics}}      Effect.andThen(
        Metric.update(
          Metric.withAttributes(ReceiptWorkflowOutcomes, { outcome }),
          1,
        ),
      ),
{{stack:/if}}{{stack:#if telemetryTraces}}      Effect.andThen(
        Effect.annotateCurrentSpan({ "receipt.outcome": outcome }),
      ),
{{stack:/if}}{{stack:#if telemetryLogs}}      Effect.andThen(
        (error === undefined
          ? Effect.logInfo("Receipt workflow confirmed")
          : Effect.logWarning("Receipt workflow stopped after a write failure").pipe(
              Effect.annotateLogs({ retryable: error.retryable }),
            )
        ).pipe(Effect.annotateLogs({ outcome })),
      ),
{{stack:/if}}{{stack:#if telemetryEnabled}}    ),
  });
};

{{stack:/if}}export const ReceiptLayer = Layer.unwrap(
  Effect.gen(function* () {
    const receipts = yield* Receipts;

    return Receipt.toLayer(
      Effect.fn("Receipt.run")(function* ({ id }) {
        yield* Activity.make({
          name: "RecordReceipt",
          error: ReceiptWriteError,
          execute: receipts.record(id).pipe(
            Effect.tap(() => Console.log(`Recorded ${id}`)),
{{stack:#if telemetryMetrics}}            (write) => Activity.CurrentAttempt.pipe(
              Effect.flatMap((attempt) =>
                Metric.update(
                  Metric.withAttributes(ReceiptWriteAttempts, {
                    attempt: attempt === 1 ? "initial" : "retry",
                  }),
                  1,
                ),
              ),
              Effect.andThen(write),
            ),
{{stack:/if}}{{stack:#if telemetryTraces}}            (write) => Activity.CurrentAttempt.pipe(
              Effect.tap((attempt) =>
                Effect.annotateCurrentSpan({ "receipt.write.attempt": attempt }),
              ),
              Effect.andThen(write),
              Effect.tapError((error) =>
                Effect.annotateCurrentSpan({
                  "receipt.write.retryable": error.retryable,
                }),
              ),
            ),
{{stack:/if}}          ),
        }).pipe(
          Activity.retry({
            schedule: Schedule.exponential("2 seconds"),
            times: 2,
            while: (error) => error.retryable,
          }),
          Effect.provideService(DurableClock.InMemoryThreshold, Duration.zero),
{{stack:#if telemetryEnabled}}          Effect.tapError(recordOutcome),
{{stack:/if}}        );

        yield* DurableClock.sleep({
          name: "ConfirmReceipt",
          duration: "5 seconds",
          inMemoryThreshold: 0,
        });

{{stack:#if telemetryEnabled}}        // The workflow may replay after the durable wait. The engine memoizes this activity.
        yield* recordOutcome();
{{stack:/if}}        return id;
      }),
    );
  }),
);
