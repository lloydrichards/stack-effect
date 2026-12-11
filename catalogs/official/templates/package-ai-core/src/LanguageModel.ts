import { AnthropicClient, AnthropicLanguageModel } from "@effect/ai-anthropic";
import { Config, Effect, Layer } from "effect";
import { FetchHttpClient, HttpClient } from "effect/http";

const AnthropicClientLayer = AnthropicClient.layerConfig({
  apiKey: Config.Redacted("ANTHROPIC_API_KEY"),
}).pipe(
  Layer.updateService(HttpClient.HttpClient, (client) =>
    HttpClient.transformResponse(
      client,
      Effect.provideService(HttpClient.TracerPropagationEnabled, false),
    ),
  ),
  Layer.provide(FetchHttpClient.layer),
);

export const SmartModelLayer = AnthropicLanguageModel.model(
  "claude-sonnet-4-5",
).pipe(Layer.provide(AnthropicClientLayer));

export const FastModelLayer = AnthropicLanguageModel.model(
  "claude-haiku-4-5",
).pipe(Layer.provide(AnthropicClientLayer));
