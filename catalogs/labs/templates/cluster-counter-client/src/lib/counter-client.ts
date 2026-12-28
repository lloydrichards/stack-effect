import { CounterId, InvalidCounterId } from "@repo/domain/Counter";
import { CounterApi } from "@repo/domain/CounterApi";
import { Config, ConfigProvider, Effect, Predicate } from "effect";
import { HttpClient } from "effect/http";
import { HttpApiClient } from "effect/http-api";

const counterBrowserConfig = Config.all({
  baseUrl: Config.String("VITE_SERVER_URL").pipe(
    Config.withDefault("http://localhost:9000"),
  ),
});

export const { baseUrl: counterBaseUrl } = Effect.runSync(
  counterBrowserConfig.pipe(
    Effect.provide(ConfigProvider.layer(ConfigProvider.fromUnknown(import.meta.env))),
  ),
);

const makeCounterClient = HttpApiClient.make(CounterApi, { baseUrl: counterBaseUrl });

export const incrementCounter = Effect.fn("CounterClient.increment")(function* (
  input: string,
) {
  const id = yield* CounterId.makeEffect(input).pipe(
    Effect.mapError((cause) => new InvalidCounterId({ cause })),
  );

  const client = yield* makeCounterClient;

  return yield* client.counters.increment({ params: { id } }).pipe(
    Effect.provideService(HttpClient.TracerPropagationEnabled, false),
  );
});

export const counterError = (failure: { readonly _tag: string } | undefined) =>
  Predicate.isTagged(failure, "InvalidCounterId")
    ? "Start the ID with a letter or digit. Use only ASCII letters, digits, hyphens, and underscores."
    : "Could not increment the counter. Check the server and try again.";
