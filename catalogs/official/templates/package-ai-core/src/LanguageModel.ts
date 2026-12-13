import { AnthropicClient, AnthropicLanguageModel } from "@effect/ai-anthropic";
import { Config, {{stack:#if telemetryMetrics}}Effect, {{stack:/if}}Layer{{stack:#if telemetryMetrics}}, Stream{{stack:/if}} } from "effect";
import { FetchHttpClient } from "effect/http";
{{stack:#if telemetryMetrics}}import { observeProviderRound } from "./workflow/MailboxEvents";
{{stack:/if}}

const AnthropicClientLayer = AnthropicClient.layerConfig({
  apiKey: Config.Redacted("ANTHROPIC_API_KEY"),
}).pipe(Layer.provide(FetchHttpClient.layer));

{{stack:#if telemetryMetrics}}const ObservedAnthropicClientLayer = Layer.effect(
  AnthropicClient.AnthropicClient,
  Effect.map(AnthropicClient.AnthropicClient, (client) => ({
    ...client,
    createMessageStream: (options) =>
      client.createMessageStream(options).pipe(
        Effect.map(([response, events]) => {
          let input = 0;
          let cacheRead = 0;
          let cacheWrite = 0;
          let output = 0;

          return [
            response,
            events.pipe(
              Stream.tap((event) => {
                if (event.type === "message_start") {
                  input = event.message.usage.input_tokens;
                  cacheRead = event.message.usage.cache_read_input_tokens ?? 0;
                  cacheWrite = event.message.usage.cache_creation_input_tokens ?? 0;
                }
                if (event.type === "message_delta") {
                  input = event.usage.input_tokens ?? input;
                  cacheRead = event.usage.cache_read_input_tokens ?? cacheRead;
                  cacheWrite = event.usage.cache_creation_input_tokens ?? cacheWrite;
                  output = event.usage.output_tokens;
                }
                return event.type === "message_stop"
                  ? observeProviderRound(input + cacheRead + cacheWrite, output)
                  : Effect.void;
              }),
            ),
          ];
        }),
      ),
  })),
).pipe(Layer.provide(AnthropicClientLayer));

{{stack:/if}}export const SmartModelLayer = AnthropicLanguageModel.model(
  "claude-sonnet-4-5",
).pipe(Layer.provide({{stack:#if telemetryMetrics}}Observed{{stack:/if}}AnthropicClientLayer));

export const FastModelLayer = AnthropicLanguageModel.model(
  "claude-haiku-4-5",
).pipe(Layer.provide({{stack:#if telemetryMetrics}}Observed{{stack:/if}}AnthropicClientLayer));
