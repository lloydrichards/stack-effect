import { EventRpc, RpcApi, TickEvent } from "@repo/domain/Rpc";
import { type Cause, Effect, Layer, Queue{{stack:#if telemetryMetrics}}, Clock, Duration, Exit, Metric{{stack:/if}} } from "effect";
import { RpcSerialization, RpcServer{{stack:#if telemetryMetrics}}, RpcMiddleware{{stack:/if}} } from "effect/rpc";

const EventRpcHandlers = EventRpc.toLayer({
  tick: Effect.fnUntraced(function* (payload) {
    const queue = yield* Queue.unbounded<TickEvent, Cause.Done>();
    yield* Effect.forkScoped(
      Effect.gen(function* () {
        yield* Queue.offer(queue, TickEvent.cases.starting.make({}));
        yield* Effect.sleep("3 seconds");

        for (let i = 0; i < payload.ticks; i++) {
          yield* Effect.sleep("1 second");
          yield* Queue.offer(queue, TickEvent.cases.tick.make({}));
        }

        yield* Queue.offer(queue, TickEvent.cases.end.make({}));
      }).pipe(Effect.ensuring(Queue.end(queue))),
    );

    return queue;
  }),
});

const RpcHandlers = Layer.mergeAll(EventRpcHandlers);

{{stack:#if telemetryMetrics}}class RpcMetrics extends RpcMiddleware.Service<RpcMetrics>()("RpcMetrics") {}

const rpcOutcome = (exit: Exit.Exit<unknown, unknown>) => {
  if (Exit.isSuccess(exit)) return "success";
  if (Exit.hasDies(exit)) return "defect";
  if (Exit.hasFails(exit)) return "failure";
  return Exit.hasInterrupts(exit) ? "interrupted" : "failure";
};

const rpcRequests = Metric.counter("rpc.server.requests", {
  incremental: true,
});
const rpcRequestDuration = Metric.timer("rpc.server.handler.duration");
const RpcMetricsLayer = Layer.succeed(RpcMetrics)((handler, { rpc }) =>
  Effect.gen(function* () {
    const started = yield* Clock.monotonicTimeNanos;

    return yield* handler.pipe(
      Effect.onExit(
        Effect.fnUntraced(function* (exit) {
          const finished = yield* Clock.monotonicTimeNanos;
          const attributes = {
            "rpc.method": rpc._tag,
            outcome: rpcOutcome(exit),
          };
          yield* Metric.update(
            Metric.withAttributes(rpcRequests, attributes),
            1,
          );
          yield* Metric.update(
            Metric.withAttributes(rpcRequestDuration, attributes),
            Duration.nanos(finished - started),
          );
        }),
      ),
    );
  }),
);

{{stack:/if}}export const EventRpcRoutes = RpcServer.layerHttp({
  group: RpcApi{{stack:#if telemetryMetrics}}.middleware(RpcMetrics){{stack:/if}},
  path: "/rpc",
  protocol: "http",
}).pipe(
  Layer.provide(RpcHandlers),
{{stack:#if telemetryMetrics}}  Layer.provide(RpcMetricsLayer),
{{stack:/if}}  Layer.provide(RpcSerialization.layerNdjson),
);
