import { IncrementCounter } from "@repo/domain/CounterMcpApp";
import { Option } from "effect";
import { ToolView } from "../mcp-app/tool-view";
import { CounterForm } from "./counter-form";

export const CounterView = () => (
  <ToolView tool={IncrementCounter}>
    {(result) => (
      // A new result from the host starts the form from that counter.
      <CounterForm
        key={Option.match(result, {
          onNone: () => "empty",
          onSome: ({ id, count }) => `${id}:${count}`,
        })}
        initial={Option.getOrUndefined(result)}
      />
    )}
  </ToolView>
);
