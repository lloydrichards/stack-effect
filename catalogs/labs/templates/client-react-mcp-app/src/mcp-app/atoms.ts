import { Effect } from "effect";
import { runtime } from "@/lib/atom";
import { McpAppHost } from "./host";

export const toolCallAtom = runtime.subscriptionRef(
  McpAppHost.use((host) => Effect.succeed(host.toolCall)),
);

