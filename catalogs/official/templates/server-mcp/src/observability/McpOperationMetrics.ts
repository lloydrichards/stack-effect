import {
  Cause,
  Clock,
  Duration,
  Effect,
  Exit,
  Layer,
  Metric,
  Predicate,
} from "effect";
import { McpServer } from "effect/ai";

const operations = Metric.counter("mcp.server.operations", {
  incremental: true,
});
const operationDuration = Metric.timer("mcp.server.operation.duration");

type Operation =
  | "tools/call"
  | "tools/source-list"
  | "resources/read"
  | "prompts/get";

const getOutcome = (exit: Exit.Exit<unknown, unknown>) => {
  if (Exit.isFailure(exit)) {
    return Cause.hasInterruptsOnly(exit.cause) ? "cancelled" : "failed";
  }
  if (Predicate.isTagged(exit.value, "InputRequired")) return "input_required";
  if (
    Predicate.hasProperty(exit.value, "isError") &&
    exit.value.isError === true
  ) {
    return "tool_error";
  }
  return "completed";
};

const observe = Effect.fnUntraced(function* <A, E, R>(
  operation: Operation,
  effect: Effect.Effect<A, E, R>,
) {
  const started = yield* Clock.monotonicTimeNanos;
  return yield* effect.pipe(
    Effect.onExit(
      Effect.fnUntraced(function* (exit) {
        const finished = yield* Clock.monotonicTimeNanos;
        const attributes = { operation, outcome: getOutcome(exit) };
        yield* Metric.update(Metric.withAttributes(operations, attributes), 1);
        yield* Metric.update(
          Metric.withAttributes(operationDuration, attributes),
          Duration.nanos(finished - started),
        );
      }),
    ),
  );
});

export const McpOperationMetrics = Layer.effect(
  McpServer.McpServer,
  Effect.gen(function* () {
    const server = yield* McpServer.McpServer;
    type Server = McpServer.McpServer["Service"];
    const addTool: Server["addTool"] = (tool) =>
      server.addTool({
        ...tool,
        handle: (payload) => observe("tools/call", tool.handle(payload)),
      });
    const addToolSource: Server["addToolSource"] = (source) =>
      server.addToolSource({
        ...source,
        list: observe("tools/source-list", source.list),
        call: (name, payload) =>
          observe("tools/call", source.call(name, payload)),
      });
    const addResource: Server["addResource"] = (resource) =>
      server.addResource({
        ...resource,
        handle: observe("resources/read", resource.handle),
      });
    const addResourceTemplate: Server["addResourceTemplate"] = (template) =>
      server.addResourceTemplate({
        ...template,
        handle: (uri, params) =>
          observe("resources/read", template.handle(uri, params)),
      });
    const addPrompt: Server["addPrompt"] = (prompt) =>
      server.addPrompt({
        ...prompt,
        handle: (params) => observe("prompts/get", prompt.handle(params)),
      });

    // Keep the server's live registry getters and shared notification state.
    return McpServer.McpServer.of({
      ...server,
      get tools() {
        return server.tools;
      },
      get resources() {
        return server.resources;
      },
      get resourceTemplates() {
        return server.resourceTemplates;
      },
      get prompts() {
        return server.prompts;
      },
      addTool,
      addToolSource,
      addResource,
      addResourceTemplate,
      addPrompt,
    });
  }),
);
