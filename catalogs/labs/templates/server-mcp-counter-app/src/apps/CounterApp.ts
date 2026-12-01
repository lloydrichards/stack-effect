import { CounterApi, CounterUnavailable } from "@repo/domain/CounterApi";
import { IncrementCounter } from "@repo/domain/CounterMcpApp";
import { Config, Effect, Layer } from "effect";
import { McpServer, Tool, Toolkit } from "effect/ai";
import { FetchHttpClient, HttpClient } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { renderedBy } from "./McpApp";

const CounterAppConfig = Config.all({
  apiUrl: Config.String("COUNTER_API_URL").pipe(
    Config.withDefault("http://localhost:9000"),
  ),
});

const CounterToolkit = Toolkit.make(
  IncrementCounter.annotate(
    Tool.Meta,
    renderedBy("{{stack:dependencyPackage=server-mcp-counter-app/view}}"),
  ),
);

const CounterHandlers = CounterToolkit.toLayer(
  Effect.gen(function* () {
    const { apiUrl } = yield* CounterAppConfig;
    const client = yield* HttpApiClient.make(CounterApi, { baseUrl: apiUrl });

    return CounterToolkit.of({
      increment_counter: ({ id }) =>
        client.counters
          .increment({ params: { id } })
          .pipe(
            Effect.catchTag(["HttpClientError", "SchemaError"], () =>
              Effect.fail(new CounterUnavailable()),
            ),
          ),
    });
  }).pipe(
    Effect.provideService(HttpClient.TracerPropagationEnabled, false),
    Effect.provide(FetchHttpClient.layer),
  ),
);

export const CounterApp = McpServer.toolkit(CounterToolkit).pipe(
  Layer.provide(CounterHandlers),
);
