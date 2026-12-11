import { {{stack:#if telemetryEnabled}}Effect, {{stack:/if}}Layer } from "effect";
{{stack:#if telemetryEnabled}}import { FetchHttpClient, Headers } from "effect/http";
import { OtlpConfig } from "./OtlpConfig";
import { OtlpPrivacy } from "./OtlpPrivacy";
{{stack:/if}}
{{stack:#if telemetryLogs}}import { OtlpLogger } from "effect/observability";
{{stack:/if}}
{{stack:#if telemetryMetrics}}import { OtlpMetrics } from "effect/observability";
{{stack:/if}}
{{stack:#if telemetryTraces}}import { OtlpTracer } from "effect/observability";
{{stack:/if}}
{{stack:#if noTelemetry}}export const TelemetryLayer = Layer.empty;
{{stack:/if}}{{stack:#if telemetryEnabled}}export const TelemetryLayer = Layer.unwrap(
  Effect.gen(function* () {
    const config = yield* OtlpConfig;
    if (!config) return Layer.empty;
    const { base, headers, resource } = config;
    const options = { headers, resource };
    const redacted = yield* Headers.CurrentRedactedNames;
    return Layer.mergeAll(
      Layer.empty,
{{stack:/if}}{{stack:#if telemetryTraces}}      OtlpTracer.layer({ ...options, url: `${base}/v1/traces` }),
{{stack:/if}}{{stack:#if telemetryMetrics}}      OtlpMetrics.layer({ ...options, url: `${base}/v1/metrics` }),
{{stack:/if}}{{stack:#if telemetryLogs}}      OtlpLogger.layer({ ...options, url: `${base}/v1/logs` }),
{{stack:/if}}{{stack:#if telemetryEnabled}}    ).pipe(
      Layer.provide([FetchHttpClient.layer, OtlpPrivacy]),
      Layer.provide(
        Layer.succeed(Headers.CurrentRedactedNames, [
          ...redacted,
          ...Object.keys(headers),
        ]),
      ),
    );
  }),
);
{{stack:/if}}