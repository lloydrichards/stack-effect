import { AnthropicClient, AnthropicLanguageModel } from "@effect/ai-anthropic";
import { Config, Effect, Layer{{stack:#if telemetryEnabled}}, Stream{{stack:/if}} } from "effect";
import { FetchHttpClient } from "effect/http";
{{stack:#if telemetryEnabled}}import { observeProviderRound } from "./workflow/MailboxEvents";
{{stack:/if}}

const AnthropicConfig = Config.all({
  apiKey: Config.Redacted("ANTHROPIC_API_KEY"),
});

const AnthropicClientLayer = Layer.unwrap(
  Effect.gen(function* () {
    const config = yield* AnthropicConfig;

    return AnthropicClient.layer(config);
  }),
).pipe(Layer.provide(FetchHttpClient.layer));

{{stack:#if telemetryEnabled}}const ObservedAnthropicClientLayer = Layer.effect(
  AnthropicClient.AnthropicClient,
  Effect.map(AnthropicClient.AnthropicClient, (client) => ({
    ...client,
    createMessageStream: (options) =>
      client.createMessageStream(options).pipe(
        Effect.map(([response, events]) => {
{{stack:/if}}{{stack:#if telemetryMetrics}}          let input = 0;
          let cacheRead = 0;
          let cacheWrite = 0;
          let output = 0;

{{stack:/if}}{{stack:#if telemetryEnabled}}          return [
            response,
            events.pipe(
              Stream.tap((event) => {
{{stack:/if}}{{stack:#if telemetryMetrics}}                if (event.type === "message_start") {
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
{{stack:/if}}{{stack:#if telemetryEnabled}}                return event.type === "message_stop"
                  ? observeProviderRound({{stack:/if}}{{stack:#if telemetryMetrics}}input + cacheRead + cacheWrite, output{{stack:/if}}{{stack:#if telemetryEnabled}})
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
).pipe(Layer.provide({{stack:#if telemetryEnabled}}Observed{{stack:/if}}AnthropicClientLayer));

export const FastModelLayer = AnthropicLanguageModel.model(
  "claude-haiku-4-5",
).pipe(Layer.provide({{stack:#if telemetryEnabled}}Observed{{stack:/if}}AnthropicClientLayer));
