import { IncrementCounter } from "@repo/domain/CounterMcpApp";
import { ToolView } from "../mcp-app/tool-view";
import { CounterForm } from "./counter-form";

export const CounterView = () => (
  <ToolView tool={IncrementCounter.name}>
    <CounterForm />
  </ToolView>
);
