import {
  type ClientId,
  type ClientInfo,
  type ClientStatus,
  WebSocketEvent,
} from "@repo/domain/WebSocket";
import { Context, DateTime, Effect, Layer, {{stack:#if telemetryMetrics}}Metric, {{stack:/if}}PubSub, type Scope, Semaphore, Stream } from "effect";

{{stack:#if telemetryMetrics}}const unknownClientUpdates = Metric.counter("presence.status.unknown_client", {
  incremental: true,
});

{{stack:/if}}export interface PresenceUpdate {
  readonly revision: number;
  readonly event: WebSocketEvent;
}

export interface PresenceSnapshot {
  readonly revision: number;
  readonly clients: ReadonlyArray<ClientInfo>;
}

export class PresenceService extends Context.Service<
  PresenceService,
  {
    readonly addClient: (
      clientId: ClientId,
      info: ClientInfo,
    ) => Effect.Effect<void>;
    readonly removeClient: (clientId: ClientId) => Effect.Effect<void>;
    readonly setStatus: (
      clientId: ClientId,
      status: ClientStatus,
    ) => Effect.Effect<void>;
    readonly snapshot: () => PresenceSnapshot;
    readonly connect: (client: ClientInfo) => Effect.Effect<
      {
        readonly initial: PresenceSnapshot;
        readonly updates: Stream.Stream<PresenceUpdate>;
      },
      never,
      Scope.Scope
    >;
    readonly getClients: () => ReadonlyArray<ClientInfo>;
    readonly subscribe: Stream.Stream<WebSocketEvent>;
  }
>()("PresenceService") {
  static readonly layer = Layer.effect(
    PresenceService,
    Effect.gen(function* () {
      const clientsMap = new Map<ClientId, ClientInfo>();

      const pubsub = yield* Effect.acquireRelease(
        PubSub.sliding<PresenceUpdate>(1_000),
        PubSub.shutdown,
      );

      const writes = yield* Semaphore.make(1);
      let revision = 0;

      // Keep state changes and their revisions in publication order.
      const mutate = (action: Effect.Effect<void>) =>
        writes.withPermit(Effect.uninterruptible(action));

      const publish = (event: WebSocketEvent) => {
        revision++;

        return PubSub.publish(pubsub, { revision, event });
      };

      const register = Effect.fnUntraced(function* (
        clientId: ClientId,
        info: ClientInfo,
      ) {
        clientsMap.set(clientId, info);

        yield* publish(WebSocketEvent.cases.user_joined.make({ client: info }));
      });

      const removeClient = Effect.fn("PresenceService.removeClient")(function* (
        clientId: ClientId,
      ) {
        const client = clientsMap.get(clientId);

        if (client) {
          const disconnectedAt = yield* DateTime.now;

          clientsMap.delete(clientId);

          yield* publish(
            WebSocketEvent.cases.user_left.make({ clientId, disconnectedAt }),
          );
        }
      }, mutate);

      const setStatus = Effect.fn("PresenceService.setStatus")(function* (
        clientId: ClientId,
        status: ClientStatus,
      ) {
        const client = clientsMap.get(clientId);

        if (client) {
          const changedAt = yield* DateTime.now;
          clientsMap.set(clientId, { ...client, status });

          yield* publish(
            WebSocketEvent.cases.status_changed.make({
              clientId,
              status,
              changedAt,
            }),
          );
        }{{stack:#if telemetryMetrics}} else {
          yield* Metric.update(unknownClientUpdates, 1);
        }{{stack:/if}}
      }, mutate);

      const getClients = () => Array.from(clientsMap.values());

      const snapshot = (): PresenceSnapshot => ({
        revision,
        clients: getClients(),
      });

      const subscribe = Stream.fromPubSub(pubsub).pipe(
        Stream.map(({ event }) => event),
      );

      // No other writer can run between registration, subscription and snapshot.
      const connect = (client: ClientInfo) =>
        Effect.acquireRelease(
          writes.withPermit(
            Effect.gen(function* () {
              yield* register(client.clientId, client);
              const subscription = yield* PubSub.subscribe(pubsub);

              return {
                initial: snapshot(),
                updates: Stream.fromSubscription(subscription),
              };
            }),
          ),
          () => removeClient(client.clientId),
        );

      return PresenceService.of({
        addClient: Effect.fn("PresenceService.addClient")(register, mutate),
        snapshot,
        connect,
        removeClient,
        setStatus,
        getClients,
        subscribe,
      });
    }),
  );
}
