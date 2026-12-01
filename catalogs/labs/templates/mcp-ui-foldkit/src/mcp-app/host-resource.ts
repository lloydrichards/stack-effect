import { Context, Effect, Layer, Stream, SubscriptionRef } from "effect";
import { ManagedResource } from "foldkit";
import { McpAppHost } from "./host";

/** The host connection. Commands read it with `HostResource.get`. */
export const HostResource =
  ManagedResource.tag<Context.Service.Shape<typeof McpAppHost>>()(
    "McpAppHost",
  );
export type HostService = ManagedResource.ServiceOf<typeof HostResource>;

// The connection closes with the resource scope, so release has nothing to do.
export const connectHost = Layer.build(McpAppHost.layer).pipe(
  Effect.map(Context.get(McpAppHost)),
);

/** Streams the host's tool calls while `connected` is true. */
export const toolCalls = (connected: boolean) =>
  connected
    ? Stream.unwrap(
        Effect.map(HostResource.get, (host) =>
          SubscriptionRef.changes(host.toolCall),
        ),
      ).pipe(Stream.catch(() => Stream.empty))
    : Stream.empty;
