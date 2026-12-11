import { Config, Effect, Option, Redacted, Schema } from "effect";
import { SecureRandom } from "effect/crypto";

const defaultInstanceId = SecureRandom.uuidV4Unsafe();
const Endpoint = "OTEL_EXPORTER_OTLP_ENDPOINT";
const HeadersSetting = "OTEL_EXPORTER_OTLP_HEADERS";

class InvalidTelemetryConfig extends Schema.TaggedError<
  InvalidTelemetryConfig,
  { readonly brand: unique symbol }
>()("InvalidTelemetryConfig", {
  setting: Schema.String,
  expected: Schema.String,
}) {
  override get message(): string {
    return `Invalid ${this.setting}. Expected ${this.expected}.`;
  }
}

const parseHeaders = (input: string): Record<string, string> =>
  Object.fromEntries(
    input.split(",").map((entry) => {
      const separator = entry.indexOf("=");
      if (separator < 1) throw new Error(HeadersSetting);
      const name = entry.slice(0, separator).trim().toLowerCase();
      const value = decodeURIComponent(entry.slice(separator + 1).trim());
      // Fetch validates field names and values before they can reach the wire.
      new Headers([[name, value]]);
      return [name, value];
    }),
  );

export const OtlpConfig = Effect.gen(function* () {
  const endpoint = yield* Config.option(Config.Redacted(Endpoint));
  if (Option.isNone(endpoint)) return;
  const base = yield* Effect.try({
    try: () => {
      const input = Redacted.value(endpoint.value);
      const url = new URL(input);
      if (
        !/^https?:\/\//i.test(input) ||
        url.username ||
        url.password ||
        url.href.includes("?") ||
        url.href.includes("#")
      ) {
        throw new Error(Endpoint);
      }
      return url.href.replace(/\/+$/, "");
    },
    catch: () =>
      new InvalidTelemetryConfig({
        setting: Endpoint,
        expected: "an HTTP(S) base URL without credentials, query or fragment",
      }),
  });
  const secret = yield* Config.option(Config.Redacted(HeadersSetting));
  const headers = yield* Effect.try({
    try: () =>
      Option.isSome(secret) ? parseHeaders(Redacted.value(secret.value)) : {},
    catch: () =>
      new InvalidTelemetryConfig({
        setting: HeadersSetting,
        expected: "comma-separated, percent-encoded header pairs",
      }),
  });
  const serviceName = yield* Config.NonEmptyString("OTEL_SERVICE_NAME").pipe(
    Config.withDefault("{{stack:packageName}}"),
  );
  const attributes = yield* Config.Record(
    Schema.StringFromUriComponent,
    Schema.StringFromUriComponent,
    "OTEL_RESOURCE_ATTRIBUTES",
    { trim: true, keepEmptyValues: true },
  ).pipe(Config.withDefault(undefined));
  const instanceId = attributes?.["service.instance.id"] || defaultInstanceId;
  return {
    base,
    headers,
    resource: {
      serviceName,
      attributes: { "service.instance.id": instanceId },
    },
  };
});
