import { Effect, Layer } from "effect";
import {
  type OtlpLogger,
  OtlpSerialization,
  type OtlpTracer,
} from "effect/observability";

type Span =
  OtlpTracer.TraceData["resourceSpans"][number]["scopeSpans"][number]["spans"][number];

const httpSpan = (span: Span): Span => {
  const method = span.attributes.find(
    ({ key }) => key === "http.request.method",
  )?.value.stringValue;
  if (!method || (span.kind !== 2 && span.kind !== 3)) return span;
  const route = span.attributes.find(({ key }) => key === "http.route")?.value
    .stringValue;
  return {
    ...span,
    name: route ? `${method} ${route}` : method,
    attributes: span.attributes.filter(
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
  record.attributes.some(({ key }) => key === "http.method")
    ? {
        ...record,
        body: { stringValue: "Sent HTTP response" },
        attributes: record.attributes.filter(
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
          resourceSpans: resourceSpans.map((resource) => ({
            ...resource,
            scopeSpans: resource.scopeSpans.map((scope) => ({
              ...scope,
              spans: scope.spans.map(httpSpan),
            })),
          })),
        }),
      logs: ({ resourceLogs }) =>
        protobuf.logs({
          resourceLogs: resourceLogs.map((resource) => ({
            ...resource,
            scopeLogs: resource.scopeLogs.map((scope) => ({
              ...scope,
              logRecords: scope.logRecords?.map(httpLog) ?? [],
            })),
          })),
        }),
    };
  }),
).pipe(Layer.provide(OtlpSerialization.layerProtobuf));
