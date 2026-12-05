// @effect-diagnostics unstableApiUsage:off This example uses Effect's MCP protocol APIs.
import { Effect, Schema } from "effect";
import { McpClient, McpClientError, McpSchema } from "effect/ai";

/** Calls the example tool and passes its form to a direct MCP client's input handler. */
export const chooseTimeZone = Effect.fnUntraced(function* <E, R>(
  respond: (
    form: McpSchema.ElicitRequestFormParams,
  ) => Effect.Effect<McpSchema.ElicitResult, E, R>,
) {
  const client = yield* McpClient.McpClient;
  const tools = yield* client.listTools();
  const tool = tools.find(({ name }) => name === "choose_time_zone");

  if (tool === undefined) {
    return yield* new McpClientError.McpClientError({
      reason: new McpClientError.ConfigurationError({
        description: "The server does not publish choose_time_zone.",
      }),
    });
  }

  return yield* client.callTool({ tool }).pipe(
    Effect.catchReason("McpClientError", "InputRequiredError", (error) =>
      Effect.gen(function* () {
        const request = error.result.inputRequests?.["time_zone"];

        if (request?.method !== "elicitation/create") {
          return yield* new McpClientError.McpClientError({
            reason: new McpClientError.UnsupportedError({
              description: "Expected the time zone elicitation form.",
            }),
          });
        }

        const form = yield* Schema.decodeUnknownEffect(
          McpSchema.ElicitRequestFormParams,
        )(request.params);
        const answer = yield* respond(form);

        return yield* client.callTool({
          tool,
          inputResponses: { time_zone: answer },
          requestState: error.result.requestState,
        });
      }),
    ),
  );
});
