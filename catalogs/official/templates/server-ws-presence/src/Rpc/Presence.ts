{{stack:#if runtime=bun}}import { BunCrypto as PlatformCrypto } from "@effect/platform-bun";{{stack:/if}}{{stack:#if runtime=node}}import { NodeCrypto as PlatformCrypto } from "@effect/platform-node";{{stack:/if}}{{stack:#if runtime=deno}}import { DenoCrypto as PlatformCrypto } from "@effect/platform-deno";{{stack:/if}}
import {
  ClientInfo,
  WebSocketEvent,
  WebSocketRpc,
} from "@repo/domain/WebSocket";
import { ClientGenerator } from "@repo/presence/ClientGenerator";
import {
  PresenceService,
  type PresenceSnapshot,
  type PresenceUpdate,
} from "@repo/presence/PresenceService";
import { Array as Arr, {{stack:#if telemetryMetrics}}Clock, Duration, Metric, {{stack:/if}}DateTime, Effect, Layer, Queue, Stream } from "effect";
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

{{stack:/if}}const livePresence = (
  queue: Queue.Dequeue<PresenceUpdate>,
  initial: PresenceSnapshot,
  presence: PresenceService["Service"],
) => {
  // A slow reader must not stall the shared sliding subscription.
  // Repair gaps from current presence, including clients that left.
  const delivered = new Map(
    Arr.map(initial.clients, (client) => [client.clientId, client] as const),
  );

  const deliver = (revision: number, updates: Array<WebSocketEvent>) => {
    for (const event of updates) {
      if (WebSocketEvent.guards.user_joined(event)) {
        delivered.set(event.client.clientId, event.client);
      } else if (WebSocketEvent.guards.status_changed(event)) {
        const previous = delivered.get(event.clientId);

        if (previous)
          delivered.set(event.clientId, { ...previous, status: event.status });
      } else if (WebSocketEvent.guards.user_left(event)) {
        delivered.delete(event.clientId);
      }
    }

    return [revision, updates] as const;
  };

  const recover = Effect.gen(function* () {
    const now = yield* DateTime.now;
    const { revision, clients } = presence.snapshot();
    const updates: Array<WebSocketEvent> = [];
    const missing = new Set(delivered.keys());

    for (const client of clients) {
      const { clientId, status } = client;
      const previous = delivered.get(clientId);
      missing.delete(clientId);

      if (
        previous === undefined ||
        !DateTime.Equivalence(previous.connectedAt, client.connectedAt)
      ) {
        updates.push(WebSocketEvent.cases.user_joined.make({ client }));
      } else if (previous.status !== status) {
        updates.push(
          WebSocketEvent.cases.status_changed.make({
            clientId,
            status,
            changedAt: now,
          }),
        );
      }
    }

    for (const clientId of missing) {
      updates.push(
        WebSocketEvent.cases.user_left.make({
          clientId,
          disconnectedAt: now,
        }),
      );
    }

    return deliver(revision, updates);
  });

  return Stream.mapAccumArrayEffect(
    Stream.fromQueue(queue),
    () => initial.revision,
    (revision, batch) => {
      const updates: Array<WebSocketEvent> = [];

      for (const update of batch) {
        // A recovery snapshot may already cover queued or in-flight events.
        if (update.revision <= revision) continue;

        if (update.revision !== revision + 1) return recover;

        updates.push(update.event);
        revision = update.revision;
      }

      return Effect.succeed(deliver(revision, updates));
    },
  );
};

export const PresenceRpcHandlers = WebSocketRpc.toLayer(
  Effect.gen(function* () {
    const presence = yield* PresenceService;
    const gen = yield* ClientGenerator;

    return WebSocketRpc.of({
      subscribe: Effect.{{stack:#if telemetryTraces}}fn("Presence.subscribe"){{stack:/if}}{{stack:#if noTelemetryTraces}}fnUntraced{{stack:/if}}(function* () {
        const clientId = yield* gen.generateClientId;
        const connectedAt = yield* DateTime.now;
        const queue = yield* Queue.sliding<PresenceUpdate>(1_000);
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

        const { initial, updates } = yield* presence.connect(
          ClientInfo.make({ clientId, status: "online", connectedAt }),
        );

        yield* Effect.forkScoped(
          updates.pipe(
            Stream.runForEach((update) => Queue.offer(queue, update){{stack:#if telemetryLogsOrMetrics}}.pipe(Effect.tap(observeQueue)){{stack:/if}}),
            Effect.ensuring(Queue.shutdown(queue)),
          ),
          { startImmediately: true },
        );

        // The subscriber gets "connected" instead of its own user_joined.
        const existingClients = Arr.filter(
          initial.clients,
          (client) => client.clientId !== clientId,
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
        return Stream.concat(
          Stream.fromIterable(snapshot),
          livePresence(queue, initial, presence),
        );
      }, Stream.unwrap),

      setStatus: ({ clientId, status }) => presence.setStatus(clientId, status),

      getPresence: () => Effect.succeed({ clients: presence.getClients() }),
    });
  }),
);

export const PresenceRpcRoutes = RpcServer.layerHttp({
  group: WebSocketRpc,
  path: "/ws",
}).pipe(
  Layer.provide(PresenceRpcHandlers),
  Layer.provide(PresenceService.layer),
  Layer.provide(ClientGenerator.layer),
  Layer.provide(PlatformCrypto.layer),
  Layer.provide(RpcSerialization.layerNdjson),
);
