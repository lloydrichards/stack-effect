import { useAtomValue } from "@effect/atom-react";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { toolCallAtom } from "./lib/atom";

const App = () => {
  const call = useAtomValue(toolCallAtom);

  return (
    <main className="flex flex-col gap-4 bg-background p-4 text-foreground">
      {AsyncResult.builder(call)
        .onSuccess((current) =>
          !Option.exists(
            current,
            ({ name, result }) => Option.isSome(name) || Option.isSome(result),
          ) ? (
            <p className="text-muted-foreground text-sm">
              Waiting for the host to call a tool.
            </p>
          ) : null,
        )
        .onFailure(() => (
          <p className="text-destructive text-sm">
            Open this page from an MCP host that supports MCP Apps.
          </p>
        ))
        .onInitial(() => (
          <p className="text-muted-foreground text-sm">Connecting to the host.</p>
        ))
        .orNull()}

      {/* @slot:views */}
    </main>
  );
};

export default App;
