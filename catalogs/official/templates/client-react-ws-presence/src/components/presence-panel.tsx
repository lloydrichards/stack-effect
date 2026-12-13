import { Array as Arr, String as Str } from "effect";
import { useAtom, useAtomSet } from "@effect/atom-react";
import type {
  ClientId,
  ClientInfo,
  ClientStatus,
  WebSocketEvent,
} from "@repo/domain/WebSocket";
import { AsyncResult } from "effect/reactivity";
import { useEffect, useMemo } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  presenceSubscriptionAtom,
  WebSocketClient,
} from "@/lib/web-socket-client";

type Connection = "connected" | "connecting" | "disconnected";

const CONNECTION_BADGE = {
  connected: "border-primary/30 bg-primary/10 text-primary",
  connecting: "border-secondary/50 bg-secondary text-secondary-foreground",
  disconnected: "border-destructive/40 bg-destructive/10 text-destructive",
} satisfies Record<Connection, string>;

const buildClientListFromEvents = (
  events: ReadonlyArray<WebSocketEvent>,
): {
  clients: Map<ClientId, ClientInfo>;
  myClientId: ClientId | null;
} => {
  const clients = new Map<ClientId, ClientInfo>();
  let myClientId: ClientId | null = null;

  for (const event of events) {
    switch (event._tag) {
      case "connected":
        myClientId = event.clientId;
        clients.set(event.clientId, {
          clientId: event.clientId,
          status: "online",
          connectedAt: event.connectedAt,
        });
        break;

      case "user_joined":
        clients.set(event.client.clientId, event.client);
        break;

      case "status_changed": {
        const existing = clients.get(event.clientId);

        if (existing) {
          clients.set(event.clientId, {
            ...existing,
            status: event.status,
          });
        }

        break;
      }

      case "user_left":
        clients.delete(event.clientId);
        break;
      default:
        event satisfies never;
    }
  }

  return { clients, myClientId };
};

export const PresencePanel = ({ className }: { className?: string }) => {
  const [eventsResult, startSubscription] = useAtom(presenceSubscriptionAtom);
  const setStatus = useAtomSet(WebSocketClient.mutation("setStatus"));

  useEffect(() => {
    startSubscription();
  }, [startSubscription]);

  const events = AsyncResult.getOrElse(
    eventsResult,
    () => [] as ReadonlyArray<WebSocketEvent>,
  );

  const { clients: clientMap, myClientId } = useMemo(
    () => buildClientListFromEvents(events),
    [events],
  );

  const clients = useMemo(() => Array.from(clientMap.values()), [clientMap]);

  const handleSetStatus = (status: ClientStatus) => {
    if (!myClientId) {
      return;
    }

    setStatus({
      payload: { clientId: myClientId, status },
    });
  };

  const getStatusColor = (status: ClientStatus) => {
    switch (status) {
      case "online":
        return "bg-primary";
      case "away":
        return "bg-secondary";
      case "busy":
        return "bg-destructive";
      default:
        status satisfies never;

        return "bg-muted-foreground";
    }
  };

  const connection = AsyncResult.match(eventsResult, {
    onInitial: (): Connection => "connecting",
    onFailure: (): Connection => "disconnected",
    onSuccess: (): Connection => (myClientId ? "connected" : "connecting"),
  });

  const isConnected = connection === "connected";

  return (
    <Card className={cn("flex h-full flex-col", className)}>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle>WebSocket Presence (RPC)</CardTitle>
            <p className="text-xs text-muted-foreground">
              Realtime status updates over RPC.
            </p>
          </div>
          <span
            className={cn(
              "inline-flex items-center rounded-full border px-2 py-0.5 text-[0.65rem]",
              CONNECTION_BADGE[connection],
            )}
          >
            {connection}
          </span>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <div className="flex gap-2">
          <Button
            onClick={() => handleSetStatus("online")}
            className="flex-1"
            disabled={!isConnected}
          >
            Online
          </Button>
          <Button
            variant="secondary"
            onClick={() => handleSetStatus("away")}
            className="flex-1"
            disabled={!isConnected}
          >
            Away
          </Button>
          <Button
            variant="outline"
            onClick={() => handleSetStatus("busy")}
            className="flex-1"
            disabled={!isConnected}
          >
            Busy
          </Button>
        </div>

        <div className="rounded-none border border-border bg-muted/50 p-3">
          <h4 className="mb-2 font-medium text-foreground text-xs uppercase tracking-[0.2em]">
            Connected Clients ({clients.length})
          </h4>
          {clients.length === 0 ? (
            <p className="text-muted-foreground text-xs">
              No clients connected
            </p>
          ) : (
            <ul className="space-y-1">
              {Arr.map(clients, (client: ClientInfo) => (
                <li
                  key={client.clientId}
                  className="flex items-center gap-2 text-xs"
                >
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full",
                      getStatusColor(client.status),
                    )}
                  />
                  <span className="font-mono text-muted-foreground">
                    {Str.slice(client.clientId, 0, 8)}...
                  </span>
                  <span className="text-muted-foreground">
                    ({client.status})
                  </span>
                  {client.clientId === myClientId && (
                    <span className="text-primary text-[0.6rem] uppercase tracking-[0.2em]">
                      you
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
};
