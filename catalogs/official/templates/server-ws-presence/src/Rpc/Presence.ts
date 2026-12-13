{{stack:#if runtime=bun}}import { BunCrypto as PlatformCrypto } from "@effect/platform-bun";{{stack:/if}}{{stack:#if runtime=node}}import { NodeCrypto as PlatformCrypto } from "@effect/platform-node";{{stack:/if}}{{stack:#if runtime=deno}}import { DenoCrypto as PlatformCrypto } from "@effect/platform-deno";{{stack:/if}}
import {
  ClientInfo,
  WebSocketEvent,
  WebSocketRpc,
} from "@repo/domain/WebSocket";
import { ClientGenerator } from "@repo/presence/ClientGenerator";
import { PresenceService } from "@repo/presence/PresenceService";
import { Array as Arr, {{stack:#if telemetryMetrics}}Clock, Duration, Metric, {{stack:/if}}DateTime, Effect, Layer, Predicate, Queue, Stream } from "effect";
import { RpcSerialization, RpcServer } from "effect/rpc";

{{stack:#if telemetryMetrics}}const activeSubscriptions = Metric.gauge("presence.subscriptions.active");
const subscriptionEvents = Metric.counter("presence.subscription.events", {
  incremental: true,
});
const opened = subscriptionEvents.pipe(Metric.withAttributes({ event: "opened" }));
const closed = subscriptionEvents.pipe(Metric.withAttributes({ event: "closed" }));
const subscriptionLifetime = Metric.histogram("presence.subscription.duration_ms", {
  boundaries: [100, 500, 1_000, 10_000, 60_000, 300_000, 1_800_000, 3_600_000],
});
const subscriptionQueueHighWater = Metric.histogram("presence.subscription.queue_high_water", {
  boundaries: [0, 1, 10, 50, 100, 500, 1_000, 5_000, 10_000],
});

{{stack:/if}}const PresenceRpcHandlers = WebSocketRpc.toLayer(
  Effect.gen(function* () {
    const presence = yield* PresenceService;
    const gen = yield* ClientGenerator;

    return WebSocketRpc.of({
      subscribe: Effect.{{stack:#if telemetryTraces}}fn("Presence.subscribe"){{stack:/if}}{{stack:#if noTelemetryTraces}}fnUntraced{{stack:/if}}(function* () {
        const clientId = yield* gen.generateClientId;
        const connectedAt = yield* DateTime.now;
        const queue = yield* Queue.unbounded<WebSocketEvent>();
{{stack:#if telemetryMetrics}}        let highWater = 0;
{{stack:/if}}{{stack:#if telemetryLogs}}        let reportedBacklog = false;
{{stack:/if}}{{stack:#if telemetryLogsOrMetrics}}        const observeQueue = Effect.suspend(() => {
          const pending = Queue.sizeUnsafe(queue);
{{stack:/if}}{{stack:#if telemetryMetrics}}          highWater = Math.max(highWater, pending);
{{stack:/if}}{{stack:#if telemetryLogs}}          if (pending >= 1_000 && !reportedBacklog) {
            reportedBacklog = true;
            return Effect.logWarning("Presence subscription has an event backlog").pipe(
              Effect.annotateLogs({ pending }),
            );
          }
{{stack:/if}}{{stack:#if telemetryLogsOrMetrics}}          return Effect.void;
        });
{{stack:/if}}

        yield* Effect.forkScoped(
          presence.subscribe.pipe(
            // The subscriber gets "connected" instead of its own user_joined.
            Stream.filter(
              (event) =>
                !Predicate.isTagged(event, "user_joined") ||
                event.client.clientId !== clientId,
            ),
            Stream.runForEach((event) => Queue.offer(queue, event){{stack:#if telemetryLogsOrMetrics}}.pipe(Effect.tap(observeQueue)){{stack:/if}}),
            Effect.ensuring(
              Effect.andThen(
                presence.removeClient(clientId),
                Queue.shutdown(queue),
              ),
            ),
          ),
        );

        // Read the existing clients before addClient lists this one.
        const existingClients = presence.getClients();
        yield* presence.addClient(
          clientId,
          ClientInfo.make({ clientId, status: "online", connectedAt }),
        );

        const snapshot = [
          WebSocketEvent.cases.connected.make({ clientId, connectedAt }),
          ...Arr.map(existingClients, (client) =>
            WebSocketEvent.cases.user_joined.make({ client }),
          ),
        ];

{{stack:#if telemetryMetrics}}        highWater = Math.max(
          highWater,
          snapshot.length + Queue.sizeUnsafe(queue),
        );
{{stack:/if}}{{stack:#if telemetryTraces}}        yield* Effect.annotateCurrentSpan(
          "presence.snapshot.clients",
          existingClients.length,
        );
{{stack:/if}}{{stack:#if telemetryMetrics}}        const openSubscription = Effect.gen(function* () {
          const startedAt = yield* Clock.monotonicTimeNanos;
          yield* Metric.update(opened, 1);
          yield* Metric.modify(activeSubscriptions, 1);
          return startedAt;
        });

        const closeSubscription = Effect.fnUntraced(function* (startedAt: bigint) {
          const endedAt = yield* Clock.monotonicTimeNanos;
          yield* Metric.modify(activeSubscriptions, -1);
          yield* Metric.update(closed, 1);
          yield* Metric.update(
            subscriptionLifetime,
            Duration.toMillis(Duration.nanos(endedAt - startedAt)),
          );
          yield* Metric.update(subscriptionQueueHighWater, highWater);
        });

        yield* Effect.acquireRelease(openSubscription, closeSubscription);

{{stack:/if}}
        return Stream.concat(Stream.fromIterable(snapshot), Stream.fromQueue(queue));
      }, Stream.unwrap),

      setStatus: ({ clientId, status }) => presence.setStatus(clientId, status),

      getPresence: () => Effect.succeed({ clients: presence.getClients() }),
    });
  }),
).pipe(
  Layer.provide(PresenceService.layer),
  Layer.provide(ClientGenerator.layer),
  Layer.provide(PlatformCrypto.layer),
);

export const PresenceRpcRoutes = RpcServer.layerHttp({
  group: WebSocketRpc,
  path: "/ws",
}).pipe(
  Layer.provide(PresenceRpcHandlers),
  Layer.provide(RpcSerialization.layerNdjson),
);
