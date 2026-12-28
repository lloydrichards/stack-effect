import { CounterId, InvalidCounterId } from "@repo/domain/Counter";
import { IncrementCounter } from "@repo/domain/CounterMcpApp";
import { Effect } from "effect";
import { runtime } from "../atom";
import { McpAppHost } from "../../mcp-app/host";

// The app page has no network access, so the form increments through the host.
export const incrementCounterAtom = runtime.fn(
  Effect.fnUntraced(function* (input: string) {
    const id = yield* CounterId.makeEffect(input).pipe(
      Effect.mapError((cause) => new InvalidCounterId({ cause })),
    );

    const host = yield* McpAppHost;

    return yield* host.callTool(IncrementCounter, { id });
  }),
);
