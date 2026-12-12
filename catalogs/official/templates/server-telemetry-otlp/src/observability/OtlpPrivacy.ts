import { Array as Arr, Effect, Layer, Option } from "effect";
import {
  type OtlpLogger,
  OtlpSerialization,
  type OtlpTracer,
} from "effect/observability";

type Span =
  OtlpTracer.TraceData["resourceSpans"][number]["scopeSpans"][number]["spans"][number];

const attribute = (span: Span, key: string) =>
  Option.getOrUndefined(
    Arr.findFirst(span.attributes, (entry) => entry.key === key),
  )?.value.stringValue;

const httpSpan = (span: Span): Span => {
  const method = attribute(span, "http.request.method");
  if (!method || (span.kind !== 2 && span.kind !== 3)) return span;
  const route = attribute(span, "http.route");
  return {
    ...span,
    name: route ? `${method} ${route}` : method,
    attributes: Arr.filter(
      span.attributes,
      ({ key }) =>
        key === "http.request.method" ||
        key === "http.route" ||
        key === "http.response.status_code",
    ),
    // HTTP failure messages and exception events can include the original URL.
    status: { code: span.status.code },
    events: [],
  };
};

type LogRecord = NonNullable<
  OtlpLogger.LogsData["resourceLogs"][number]["scopeLogs"][number]["logRecords"]
>[number];

const httpLog = (record: LogRecord): LogRecord =>
  // Effect's access logger adds http.url on both success and failure.
  Arr.some(record.attributes, ({ key }) => key === "http.url")
    ? {
        ...record,
        body: { stringValue: "Sent HTTP response" },
        attributes: Arr.filter(
          record.attributes,
          ({ key }) => key === "http.method" || key === "http.status",
        ),
      }
    : record;

export const OtlpPrivacy = Layer.effect(
  OtlpSerialization.OtlpSerialization,
  Effect.gen(function* () {
    const protobuf = yield* OtlpSerialization.OtlpSerialization;
    return {
      metrics: protobuf.metrics,
      traces: ({ resourceSpans }) =>
        protobuf.traces({
          resourceSpans: Arr.map(resourceSpans, (resource) => ({
            ...resource,
            scopeSpans: Arr.map(resource.scopeSpans, (scope) => ({
              ...scope,
              spans: Arr.map(scope.spans, httpSpan),
            })),
          })),
        }),
      logs: ({ resourceLogs }) =>
        protobuf.logs({
          resourceLogs: Arr.map(resourceLogs, (resource) => ({
            ...resource,
            scopeLogs: Arr.map(resource.scopeLogs, (scope) => ({
              ...scope,
              logRecords: Arr.map(scope.logRecords ?? [], httpLog),
            })),
          })),
        }),
    };
  }),
).pipe(Layer.provide(OtlpSerialization.layerProtobuf));
