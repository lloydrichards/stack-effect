import { ChatMessage, ChatPreparationError } from "@repo/domain/Chat";
import { UnsupportedMcpContent } from "@repo/domain/McpClient";
import { McpResourceUris } from "@repo/domain/McpResource";

import { Array, Config, Context, Effect, Layer, Schema } from "effect";
import { McpClient, type McpClientError } from "effect/ai";
import { McpClientLayer } from "./McpClient";
import { mcpClientFailure, observeMcpPreparation } from "./McpPreparation";

const McpResourcesConfig = Config.all({
  uris: Config.schema(
    Schema.fromJsonString(McpResourceUris),
    "MCP_RESOURCE_URIS",
  ),
});

export const makeMcpResources = Effect.gen(function* () {
  const client = yield* McpClient.McpClient;
  const { uris } = yield* McpResourcesConfig;

  const readUri = (uri: string) =>
    client.readResource({ uri }).pipe(
      Effect.flatMap((resource) =>
        Effect.forEach(resource.contents, (content) =>
          "text" in content
            ? Effect.succeed(
                ChatMessage.make({
                  role: "user",
                  content: `MCP resource ${content.uri}\n${content.text}`,
                }),
              )
            : Effect.fail(
                new UnsupportedMcpContent({
                  capability: "resource",
                  source: content.uri,
                  contentType: content.mimeType ?? "binary",
                  message: `MCP resource ${content.uri} contains non-text content`,
                }),
              ),
        ),
      ),
    );

  const read = Effect.gen(function* () {
    const messages = yield* Effect.forEach(uris, readUri);

    return Array.flatten(messages);
  }).pipe(
    observeMcpPreparation(
      "resources/read",
      (error: McpClientError.McpClientError | UnsupportedMcpContent) =>
        Schema.is(UnsupportedMcpContent)(error)
          ? "unsupported-content"
          : mcpClientFailure(error),
    ),
    Effect.mapError(
      (error) =>
        new ChatPreparationError({
          reason: {
            code: Schema.is(UnsupportedMcpContent)(error)
              ? "unsupported-content"
              : "remote-failure",
            message: error.message,
            source: "mcp-resource",
          },
        }),
    ),
    Effect.withSpan("McpResources.prepare"),
  );

  return McpResources.of({ read });
});

export class McpResources extends Context.Service<
  McpResources,
  {
    readonly read: Effect.Effect<
      ReadonlyArray<ChatMessage>,
      ChatPreparationError
    >;
  }
>()("McpResources") {
  static readonly layer = Layer.effect(McpResources, loadResources).pipe(
    Layer.provide(McpClientLayer),
  );
}
