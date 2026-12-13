import { type ChatFailure, ChatPreparationError } from "@repo/domain/Chat";
import { UnsupportedMcpContent } from "@repo/domain/McpClient";
import {
  McpPromptDescriptor,
  type McpPromptMessage,
  McpPromptSelection,
  McpPromptSelectionError,
} from "@repo/domain/McpPrompt";
import {
  Array as Arr,
  Option,
  Record as Rec,
  Context,
  Effect,
  Layer,
  Schema,
} from "effect";
import { McpClient, type McpClientError } from "effect/ai";
import { McpClientLayer } from "./McpClient";
{{stack:#if module=chat-mcp-telemetry-wiring}}import { mcpClientFailure, observeMcpPreparation } from "@repo/observability/Mcp";

const promptFailure = (
  error:
    | McpClientError.McpClientError
    | Schema.SchemaError
    | McpPromptSelectionError
    | UnsupportedMcpContent,
) => {
  if (Schema.is(McpPromptSelectionError)(error) || Schema.isSchemaError(error))
    return "invalid-input";
  if (Schema.is(UnsupportedMcpContent)(error)) return "unsupported-content";
  return mcpClientFailure(error);
};
{{stack:/if}}

export class McpPrompts extends Context.Service<
  McpPrompts,
  {
    readonly list: Effect.Effect<
      ReadonlyArray<McpPromptDescriptor>,
      McpClientError.McpClientError | Schema.SchemaError
    >;
    readonly render: (
      input: McpPromptSelection,
    ) => Effect.Effect<
      ReadonlyArray<McpPromptMessage>,
      | McpClientError.McpClientError
      | Schema.SchemaError
      | McpPromptSelectionError
      | UnsupportedMcpContent
    >;
  }
>()("McpPrompts") {
  static readonly layer = Layer.effect(
    McpPrompts,
    Effect.gen(function* () {
      const client = yield* McpClient.McpClient;
      const list = client
        .listPrompts()
        .pipe(
          Effect.flatMap(
            Schema.decodeUnknownEffect(Schema.Array(McpPromptDescriptor)),
          ),
{{stack:#if module=chat-mcp-telemetry-wiring}}          observeMcpPreparation("prompts/list", promptFailure),
{{stack:/if}}          Effect.withSpan("McpPrompts.list"),
        );
      const render = Effect.fn("McpPrompts.render")(function* (
        input: McpPromptSelection,
      ) {
        const selection = yield* Schema.decodeEffect(McpPromptSelection)(input);
        const prompts = yield* client.listPrompts();
        const prompt = Option.getOrUndefined(
          Arr.findFirst(prompts, (prompt) => prompt.name === selection.name),
        );
        if (prompt === undefined)
          return yield* new McpPromptSelectionError({
            message: `MCP prompt "${selection.name}" was not found`,
          });
        const args = selection.arguments ?? {};
        const declared = prompt.arguments ?? [];
        const missing = Arr.filter(
          declared,
          (arg) => arg.required === true && !Rec.has(args, arg.name),
        );
        const unknown = Arr.filter(
          Rec.keys(args),
          (name) => !Arr.some(declared, (arg) => arg.name === name),
        );
        if (missing.length > 0 || unknown.length > 0)
          return yield* new McpPromptSelectionError({
            message: `Invalid arguments for MCP prompt "${selection.name}": missing [${Arr.join(
              Arr.map(missing, (arg) => arg.name),
              ", ",
            )}], unknown [${Arr.join(unknown, ", ")}]`,
          });
        const result = yield* client.getPrompt({ prompt, arguments: args });
        return yield* Effect.forEach(result.messages, (message) => {
          if (message.content.type !== "text")
            return Effect.fail(
              new UnsupportedMcpContent({
                capability: "prompt",
                source: selection.name,
                contentType: message.content.type,
                message: `MCP prompt ${selection.name} contains unsupported ${message.content.type} content`,
              }),
            );
          return Effect.succeed({
            role: message.role,
            content: message.content.text,
          });
        });
      }{{stack:#if module=chat-mcp-telemetry-wiring}}, observeMcpPreparation("prompts/render", promptFailure){{stack:/if}});
      return McpPrompts.of({ list, render });
    }),
  ).pipe(Layer.provide(McpClientLayer));
}

const preparationCode = (error: unknown): ChatFailure["code"] => {
  if (Schema.is(McpPromptSelectionError)(error) || Schema.isSchemaError(error))
    return "invalid-input";
  if (Schema.is(UnsupportedMcpContent)(error)) return "unsupported-content";
  return "remote-failure";
};

export const readMcpPrompt = Effect.gen(function* () {
  const prompts = yield* McpPrompts;
  return Effect.fn("McpPrompts.prepareTurn")(function* (
    selection?: McpPromptSelection,
  ) {
    if (selection === undefined) return [];
    return yield* prompts.render(selection).pipe(
      Effect.mapError(
        (error) =>
          new ChatPreparationError({
            reason: {
              code: preparationCode(error),
              message: error.message,
              source: selection.name,
            },
          }),
      ),
    );
  });
});
