import {
  Array as Arr,
  Config,
  Effect,
  Exit,
  Layer,
  Option,
  String,
  Tracer,
} from "effect";
import { DevToolsClient, type DevToolsSchema } from "effect/devtools";
import { HttpMethod } from "effect/http";
import { Socket } from "effect/socket";

const DevToolsConfig = Config.all({
  enableDevTools: Config.Boolean("DEVTOOLS").pipe(Config.withDefault(false)),
  devToolsUrl: Config.String("DEVTOOLS_URL").pipe(
    Config.withDefault("ws://localhost:34437"),
  ),
});

const httpMethod = (span: DevToolsSchema.Span): string | undefined => {
  const method = span.attributes.get("http.request.method");
  if (typeof method === "string") return method;
  // The start snapshot precedes Effect HTTP's method and route attributes.
  const [name] = String.split(span.name, " ");
  return HttpMethod.isHttpMethod(name) || name === "CONNECT" ? name : undefined;
};

const safeSnapshot = (span: DevToolsSchema.Span): DevToolsSchema.Span => {
  const parent = Option.map(span.parent, (p) =>
    p._tag === "Span" ? safeSnapshot(p) : p,
  );
  // Parent spans can be live tracer instances with inherited ID getters.
  const snapshot = {
    _tag: "Span",
    traceId: span.traceId,
    spanId: span.spanId,
    sampled: span.sampled,
    name: span.name,
    attributes: span.attributes,
    status: span.status,
    parent,
  } satisfies DevToolsSchema.Span;
  const method = httpMethod(span);
  if (!method) return snapshot;
  const route = span.attributes.get("http.route");
  return {
    ...snapshot,
    name: typeof route === "string" ? `${method} ${route}` : method,
    attributes: new Map(
      Arr.filter(
        [...span.attributes],
        ([key]) =>
          key === "http.request.method" ||
          key === "http.route" ||
          key === "http.response.status_code",
      ),
    ),
    status:
      span.status._tag === "Started"
        ? span.status
        : {
            ...span.status,
            exit: Exit.isFailure(span.status.exit)
              ? Exit.fail("HTTP request failed")
              : Exit.void,
          },
  };
};

const HttpSafeClient = Layer.effect(
  DevToolsClient.DevToolsClient,
  Effect.map(DevToolsClient.make, (client) => {
    const openHttpSpans = new Set<string>();
    return DevToolsClient.DevToolsClient.of({
      sendUnsafe(record) {
        if (record._tag === "SpanEvent") {
          // HTTP exception and log events can contain the raw request.
          if (!openHttpSpans.has(record.spanId)) client.sendUnsafe(record);
          return;
        }
        if (record.status._tag === "Ended") openHttpSpans.delete(record.spanId);
        else if (httpMethod(record)) openHttpSpans.add(record.spanId);
        client.sendUnsafe(safeSnapshot(record));
      },
    });
  }),
);

export const DevToolsLayer = Layer.unwrap(
  Effect.gen(function* () {
    const config = yield* DevToolsConfig;

    if (!config.enableDevTools) {
      return Layer.empty;
    }

    return Layer.effect(Tracer.Tracer, DevToolsClient.makeTracer).pipe(
      Layer.provide(HttpSafeClient),
      Layer.provide(Socket.layerWebSocket(config.devToolsUrl)),
      Layer.provide(Socket.layerWebSocketConstructorGlobal),
    );
  }),
);
