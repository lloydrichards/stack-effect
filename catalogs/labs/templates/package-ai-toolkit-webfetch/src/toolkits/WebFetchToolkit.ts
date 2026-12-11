import { Effect, Layer, Match, pipe, Schedule, Schema, String } from "effect";
import { Tool, Toolkit } from "effect/ai";
import { FetchHttpClient, HttpClient } from "effect/http";

const MAX_CONTENT_LENGTH = 8000;
const MAX_RETRY_AFTER = "5 seconds";

const HTML_ENTITIES: ReadonlyArray<readonly [string, string]> = [
  ["&nbsp;", " "],
  ["&amp;", "&"],
  ["&lt;", "<"],
  ["&gt;", ">"],
  ["&quot;", '"'],
  ["&#039;", "'"],
];

const stripHtml = (html: string): string =>
  pipe(
    html,
    String.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ""),
    String.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ""),
    String.replace(/<[^>]+>/g, " "),
    (s) =>
      HTML_ENTITIES.reduce(
        (acc, [entity, char]) => acc.replaceAll(entity, char),
        s,
      ),
    String.replace(/\s+/g, " "),
    String.trim,
  );

const truncate = (text: string): string =>
  String.length(text) > MAX_CONTENT_LENGTH
    ? `${pipe(text, String.takeLeft(MAX_CONTENT_LENGTH))}...[truncated]`
    : text;

const fetchUrlTool = Tool.make("fetch_url", {
  description: String.stripMargin(`
    |Fetch a URL and return its content as plain text.
    |HTML is stripped automatically. Output truncated at 8000 characters.
  `),
  parameters: Schema.Struct({ url: Schema.URLFromString }),
  success: Schema.String,
  failure: Schema.String,
  failureMode: "return",
});

/**
 * Retrieves content from URLs for retrieval-augmented workflows.
 * HTML is stripped automatically and output is truncated at 8000 characters.
 *
 * @module
 */
export const WebFetchToolkit = Toolkit.make(fetchUrlTool);

/** Provides its own HTTP client for network access. */
export const WebFetchToolkitHandlers = WebFetchToolkit.toLayer(
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;

    const http = client.pipe(
      HttpClient.followRedirects(10),
      HttpClient.filterStatusOk,
      HttpClient.retryTransient({
        retryOn: "errors-only",
        schedule: Schedule.recurs(2).pipe(
          Schedule.while(HttpClient.retryAfterAtMost(MAX_RETRY_AFTER)),
        ),
      }),
    );

    return {
      fetch_url: (params) =>
        Effect.gen(function* () {
          yield* Effect.logDebug("Fetching URL");

          const response = yield* pipe(
            http.get(params.url),
            Effect.mapError((error) =>
              Match.value(error.reason).pipe(
                Match.tag(
                  "TransportError",
                  () =>
                    `Network error fetching "${params.url}": connection failed or timed out`,
                ),
                Match.tag(
                  "InvalidUrlError",
                  () => `Invalid URL: "${params.url}"`,
                ),
                Match.tag(
                  "StatusCodeError",
                  (r) =>
                    `HTTP ${globalThis.String(r.response.status)} from "${params.url}"`,
                ),
                Match.tag(
                  "EncodeError",
                  "DecodeError",
                  "EmptyBodyError",
                  () => `Failed to fetch "${params.url}": ${error.message}`,
                ),
                Match.exhaustive,
              ),
            ),
          );

          const raw = yield* pipe(
            response.text,
            Effect.mapError(
              () => `Failed to read response body from "${params.url}"`,
            ),
          );
          const contentType = String.toLowerCase(
            response.headers["content-type"] ?? "",
          );
          const text = Match.value(contentType).pipe(
            Match.when(String.includes("text/html"), () => stripHtml(raw)),
            // Content-Type is an open header value; only HTML needs stripping.
            Match.orElse(() => raw),
          );

          const result = truncate(text);

          yield* Effect.logDebug(
            `Fetched ${String.String(String.length(text))} chars (returned ${String.String(String.length(result))})`,
          );

          return result;
        }),
    };
  }),
).pipe(
  Layer.updateService(HttpClient.HttpClient, (client) =>
    HttpClient.transformResponse(
      client,
      Effect.provideService(HttpClient.TracerPropagationEnabled, false),
    ),
  ),
  Layer.provide(FetchHttpClient.layer),
);
