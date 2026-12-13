{{stack:#if runtime=bun}}import { BunRuntime, BunStdio } from "@effect/platform-bun";{{stack:/if}}{{stack:#if runtime=node}}import { NodeRuntime, NodeStdio } from "@effect/platform-node";{{stack:/if}}{{stack:#if runtime=deno}}import { DenoRuntime, DenoStdio } from "@effect/platform-deno";{{stack:/if}}
import {
  Array as Arr,
  Config,
  Console,
  Effect,
  Layer,
  Option,
  Schema,
  Stdio,
} from "effect";
import { McpClient, McpClientError, McpProtocol, McpSchema } from "effect/ai";
import { FetchHttpClient } from "effect/http";

const WorkshopClientConfig = Config.all({
  url: Config.String("MCP_URL").pipe(
    Config.withDefault("http://localhost:9009/mcp"),
  ),
});

const client = Layer.unwrap(
  Effect.gen(function* () {
    const { url } = yield* WorkshopClientConfig;

    return McpClient.layerHttp({
      name: "workshop-schedule",
      version: "0.1.0",
      url,
      protocol: McpProtocol.v2026_07_28,
      capabilities: { elicitation: { form: {} } },
    });
  }),
).pipe(Layer.provide(FetchHttpClient.layer));

const main = Effect.gen(function* () {
  const stdio = yield* Stdio.Stdio;
  const [timeZone] = yield* stdio.args;
  const server = yield* McpClient.McpClient;
  const tools = yield* server.listTools();

  const tool = Option.getOrUndefined(
    Arr.findFirst(tools, ({ name }) => name === "get_workshop_schedule"),
  );

  if (tool === undefined) {
    return yield* new McpClientError.McpClientError({
      reason: new McpClientError.ConfigurationError({
        description: "The server does not publish get_workshop_schedule.",
      }),
    });
  }

  const result = yield* server.callTool({ tool }).pipe(
    Effect.catchReason("McpClientError", "InputRequiredError", (error) =>
      Effect.gen(function* () {
        const request = error.result.inputRequests?.["time_zone"];

        if (request?.method !== "elicitation/create") {
          return yield* new McpClientError.McpClientError({
            reason: new McpClientError.UnsupportedError({
              description: "Expected the workshop schedule's time zone form.",
            }),
          });
        }

        const form = yield* Schema.decodeUnknownEffect(
          McpSchema.ElicitRequestFormParams,
        )(request.params);

        yield* Console.log(form.message);

        const answer =
          timeZone === undefined
            ? new McpSchema.ElicitDeclineResult({ action: "decline" })
            : new McpSchema.ElicitAcceptResult({
                action: "accept",
                content: { timeZone },
              });

        return yield* server.callTool({
          tool,
          inputResponses: { time_zone: answer },
          requestState: error.result.requestState,
        });
      }),
    ),
  );

  for (const block of result.content) {
    if (block.type === "text") yield* Console.log(block.text);
  }
}).pipe(Effect.provide([client, {{stack:#if runtime=bun}}BunStdio{{stack:/if}}{{stack:#if runtime=node}}NodeStdio{{stack:/if}}{{stack:#if runtime=deno}}DenoStdio{{stack:/if}}.layer]));

{{stack:#if runtime=bun}}BunRuntime{{stack:/if}}{{stack:#if runtime=node}}NodeRuntime{{stack:/if}}{{stack:#if runtime=deno}}DenoRuntime{{stack:/if}}.runMain(main);
