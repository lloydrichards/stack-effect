import { Effect } from "effect";
import { Atom } from "effect/reactivity";
import { McpAppHost } from "../mcp-app/host";

export const runtime = Atom.runtime(McpAppHost.layer);

export const toolCallAtom = runtime.subscriptionRef(
  McpAppHost.use((host) => Effect.succeed(host.toolCall)),
);
