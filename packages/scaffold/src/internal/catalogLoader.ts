import { CatalogReader } from "@repo/catalog/Catalog";
import {
  decodeDocument,
  TEMPLATE_SYNTAX_CAPABILITY,
} from "@repo/catalog/Protocol";
import {
  CatalogCapabilityError,
  type CatalogDocument,
  type CatalogSource,
  type CatalogValidationError,
  CatalogCacheEntry,
  CatalogCapabilityUnsupported,
  CatalogCompositionError,
  CatalogContentTooLarge,
  CatalogContentTypeInvalid,
  CatalogDocumentInvalid,
  CatalogFormatUnsupported,
  CatalogHttpStatusRejected,
  CatalogJsonInvalid,
  CatalogLoadError,
  CatalogLoadWarning,
  LoadedCatalogSource,
  OFFICIAL_CATALOG_CAPABILITY_QUERY,
  CatalogSourceInvalid,
  CatalogSourceUrl,
  CatalogTimedOut,
  CatalogUnavailable,
  selectsOfficialCatalog,
} from "@repo/domain/Catalog";
import { Clock, Data, Effect, Predicate, Result, Schema, Stream } from "effect";
import * as Digest from "effect/crypto/Digest";
import {
  HttpClient,
  HttpClientRequest,
  type HttpClientResponse,
} from "effect/http";
import type { CatalogCache, CatalogLoader } from "../Catalog";

const MIB = 1024 * 1024;
const MAX_CATALOG_BYTES = 8 * MIB;
const CATALOG_TIMEOUT_MILLIS = 15_000;

// Steps fail with the reason and message; `loadDocument` attaches the source once.
class LoadIssue extends Schema.TaggedError<
  LoadIssue,
  { readonly brand: unique symbol }
>()("LoadIssue", {
  reason: CatalogLoadError.fields.reason,
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}

type CachedDocument = { value: CatalogDocument; entry: CatalogCacheEntry };

// `current` holds the entry to cache once the caller accepts the document.
type DocumentFreshness = Data.TaggedEnum<{
  current: { entry: CatalogCacheEntry };
  cached: { entry: CatalogCacheEntry; warning: CatalogLoadWarning };
}>;

const DocumentFreshness = Data.taggedEnum<DocumentFreshness>();

const decodeSourceUrl = (sourceUrl: string) =>
  Schema.decodeEffect(CatalogSourceUrl)(sourceUrl).pipe(
    Effect.mapError(
      (cause) =>
        new CatalogLoadError({
          reason: new CatalogSourceInvalid(),
          sourceUrl,
          message: `Invalid catalog URL: ${sourceUrl}`,
          cause,
        }),
    ),
  );

const unqualifiedOfficialUrl = (officialUrl: string) => {
  const url = URL.parse(officialUrl);

  if (url?.search !== `?${OFFICIAL_CATALOG_CAPABILITY_QUERY}`) return undefined;
  url.search = "";

  return url.href;
};

const persistenceWarning = (entry: CatalogCacheEntry) =>
  CatalogLoadWarning.make({
    kind: "persistence",
    sourceUrl: entry.sourceUrl,
    lastValidatedAt: entry.validatedAt,
    message: `Catalog from ${entry.sourceUrl} is current, but it could not be cached.`,
  });

const describeLoad = (
  freshness: DocumentFreshness,
  warning: CatalogLoadWarning | undefined,
) => ({
  sourceUrl: freshness.entry.sourceUrl,
  digest: freshness.entry.digest,
  freshness: freshness._tag,
  warning,
});

const isTransient = ({ reason }: LoadIssue) =>
  Predicate.isTagged(reason, "CatalogUnavailable") ||
  Predicate.isTagged(reason, "CatalogTimedOut");

const isRetryableStatus = (status: number) =>
  status === 408 || status === 429 || (status >= 500 && status < 600);

const JSON_CONTENT_TYPE = /^application\/(?:[a-z0-9.+-]*\+)?json(?:\s*;|\s*$)/i;

/** @internal */
export const make = Effect.fnUntraced(function* (
  cache: CatalogCache["Service"],
) {
  const client = yield* HttpClient.HttpClient;
  const crypto = yield* Digest.Digest;

  const decodeBytes = Effect.fnUntraced(function* (
    sourceUrl: CatalogSourceUrl,
    bytes: Uint8Array,
  ) {
    const text = yield* Effect.try({
      try: () => new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      catch: (cause) =>
        new LoadIssue({
          reason: new CatalogJsonInvalid(),
          message: `Catalog from ${sourceUrl} is not UTF-8.`,
          cause,
        }),
    });

    const json = yield* Schema.decodeEffect(
      Schema.fromJsonString(Schema.Unknown),
    )(text).pipe(
      Effect.mapError(
        (cause) =>
          new LoadIssue({
            reason: new CatalogJsonInvalid(),
            message: `Catalog from ${sourceUrl} is not valid JSON.`,
            cause,
          }),
      ),
    );

    if (
      Predicate.hasProperty(json, "formatVersion") &&
      json.formatVersion !== 1
    )
      return yield* new LoadIssue({
        reason: new CatalogFormatUnsupported(),
        message: `Catalog from ${sourceUrl} uses an unsupported formatVersion.`,
      });

    return yield* decodeDocument(json).pipe(
      Effect.mapError((error) =>
        error instanceof CatalogCapabilityError
          ? new LoadIssue({
              reason: new CatalogCapabilityUnsupported(),
              message: error.capabilities.includes(TEMPLATE_SYNTAX_CAPABILITY)
                ? `Catalog from ${sourceUrl} predates the current template grammar. For custom catalogs, migrate the directives and rebuild with the matching @stack-effect/author release. For the official registry, retry after the release is promoted.`
                : error.message,
              cause: error,
            })
          : new LoadIssue({
              reason: new CatalogDocumentInvalid(),
              message: `Catalog from ${sourceUrl} is not a valid catalog document.`,
              cause: error,
            }),
      ),
    );
  });

  const readBounded = Effect.fnUntraced(function* (
    sourceUrl: CatalogSourceUrl,
    response: HttpClientResponse.HttpClientResponse,
  ) {
    // A running size bounds the read before the whole body is buffered.
    const chunks: Array<Uint8Array> = [];
    let size = 0;

    const accept = Effect.fnUntraced(function* (chunk: Uint8Array) {
      size += chunk.byteLength;

      if (size > MAX_CATALOG_BYTES)
        return yield* new LoadIssue({
          reason: new CatalogContentTooLarge({ maxBytes: MAX_CATALOG_BYTES }),
          message: `Catalog from ${sourceUrl} exceeds ${MAX_CATALOG_BYTES / MIB} MiB.`,
        });
      chunks.push(chunk);
    });

    yield* response.stream.pipe(
      Stream.mapError(
        (error) =>
          new LoadIssue({
            reason: new CatalogUnavailable(),
            message: `Could not read catalog response from ${sourceUrl}.`,
            cause: error,
          }),
      ),
      Stream.runForEach(accept),
    );

    const bytes = new Uint8Array(size);
    let offset = 0;

    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }

    return bytes;
  });

  const readCached = Effect.fnUntraced(function* (sourceUrl: CatalogSourceUrl) {
    const entry = yield* cache.read(sourceUrl);

    if (entry === undefined || entry.sourceUrl !== sourceUrl) return undefined;
    const bytes = new Uint8Array(entry.bytes);
    const digest = yield* crypto.digestHex(Digest.sha256, bytes);

    if (digest !== entry.digest) return undefined;
    const value = yield* decodeBytes(sourceUrl, bytes);

    return { value, entry: { ...entry, bytes } };
  });

  const readUsableCache = (sourceUrl: CatalogSourceUrl) =>
    readCached(sourceUrl).pipe(
      Effect.timeout(CATALOG_TIMEOUT_MILLIS),
      Effect.orElseSucceed(() => undefined),
    );

  const execute = (
    sourceUrl: CatalogSourceUrl,
    validators: CatalogCacheEntry | undefined,
  ) => {
    let request = HttpClientRequest.acceptJson(
      HttpClientRequest.get(sourceUrl),
    );

    if (validators?.etag)
      request = HttpClientRequest.setHeader(
        request,
        "if-none-match",
        validators.etag,
      );

    if (validators?.lastModified)
      request = HttpClientRequest.setHeader(
        request,
        "if-modified-since",
        validators.lastModified,
      );

    return client.execute(request).pipe(
      // Trace headers are not CORS-safelisted, so a browser would
      // preflight every catalog fetch, and hosts need not allow them.
      Effect.provideService(HttpClient.TracerPropagationEnabled, false),
      Effect.mapError(
        (cause) =>
          new LoadIssue({
            reason: new CatalogUnavailable(),
            message: `Could not fetch catalog from ${sourceUrl}.`,
            cause,
          }),
      ),
    );
  };

  const validatorsOf = (response: HttpClientResponse.HttpClientResponse) => {
    const validators: Partial<Record<"etag" | "lastModified", string>> = {};
    const etag = response.headers["etag"];
    const lastModified = response.headers["last-modified"];

    if (etag) validators.etag = etag;

    if (lastModified) validators.lastModified = lastModified;

    return validators;
  };

  const readCurrent = Effect.fnUntraced(function* (
    sourceUrl: CatalogSourceUrl,
    response: HttpClientResponse.HttpClientResponse,
  ) {
    if (isRetryableStatus(response.status))
      return yield* new LoadIssue({
        reason: new CatalogUnavailable({ status: response.status }),
        message: `Catalog server returned HTTP ${response.status} at ${sourceUrl}.`,
      });

    if (response.status !== 200)
      return yield* new LoadIssue({
        reason: new CatalogHttpStatusRejected({ status: response.status }),
        message: `Catalog server returned HTTP ${response.status} at ${sourceUrl}.`,
      });
    const contentType = response.headers["content-type"] ?? "";

    if (!JSON_CONTENT_TYPE.test(contentType))
      return yield* new LoadIssue({
        reason: new CatalogContentTypeInvalid({ contentType }),
        message: `Catalog response from ${sourceUrl} is not JSON.`,
      });

    const bytes = yield* readBounded(sourceUrl, response);
    const digest = yield* crypto.digestHex(Digest.sha256, bytes);
    const value = yield* decodeBytes(sourceUrl, bytes);
    const validatedAt = yield* Clock.currentTimeMillis;

    const entry = CatalogCacheEntry.make({
      sourceUrl,
      bytes,
      digest,
      validatedAt,
      ...validatorsOf(response),
    });

    return { value, freshness: DocumentFreshness.current({ entry }) };
  });

  const fetchCurrent = Effect.fnUntraced(function* (
    sourceUrl: CatalogSourceUrl,
    cached: CachedDocument | undefined,
  ) {
    const response = yield* execute(sourceUrl, cached?.entry);

    if (response.status !== 304) return yield* readCurrent(sourceUrl, response);
    const etag = response.headers["etag"];

    // RFC 9111 §4.3.4: a 304 whose strong ETag differs from ours cannot vouch for our bytes.
    const etagMismatch =
      etag !== undefined &&
      !etag.startsWith("W/") &&
      etag !== cached?.entry.etag;

    if (cached !== undefined && !etagMismatch) {
      const validatedAt = yield* Clock.currentTimeMillis;

      return {
        value: cached.value,
        freshness: DocumentFreshness.current({
          entry: { ...cached.entry, validatedAt, ...validatorsOf(response) },
        }),
      };
    }

    // A 304 without cached data or with a foreign strong ETag cannot revalidate; ask once more.
    const retried = yield* execute(sourceUrl, undefined);

    if (retried.status === 304)
      return yield* new LoadIssue({
        reason: new CatalogUnavailable(),
        message: `Catalog server returned 304 without usable cached data at ${sourceUrl}.`,
      });

    return yield* readCurrent(sourceUrl, retried);
  });

  // Callers persist a `current` document once they accept it, so a selection
  // that fails to compose never replaces a source's last validated entry.
  const loadDocument = (
    sourceUrl: CatalogSourceUrl,
    legacyUrl: CatalogSourceUrl | undefined,
  ) =>
    Effect.gen(function* () {
      const startedAt = yield* Clock.currentTimeMillis;

      const cached = yield* readUsableCache(sourceUrl);

      const remaining =
        CATALOG_TIMEOUT_MILLIS - ((yield* Clock.currentTimeMillis) - startedAt);

      const timedOut = Effect.fail(
        new LoadIssue({
          reason: new CatalogTimedOut({
            timeoutMillis: CATALOG_TIMEOUT_MILLIS,
          }),
          message: `Catalog load timed out after ${CATALOG_TIMEOUT_MILLIS / 1000} seconds at ${sourceUrl}.`,
        }),
      );

      const current =
        remaining <= 0
          ? timedOut
          : fetchCurrent(sourceUrl, cached).pipe(
              Effect.timeoutOrElse({
                duration: remaining,
                orElse: () => timedOut,
              }),
            );

      return yield* current.pipe(
        Effect.catchIf(
          isTransient,
          Effect.fnUntraced(function* (issue) {
            const fallback =
              cached ??
              (legacyUrl === undefined
                ? undefined
                : yield* readUsableCache(legacyUrl));

            if (fallback === undefined) return yield* issue;

            return {
              value: fallback.value,
              freshness: DocumentFreshness.cached({
                entry: fallback.entry,
                warning: CatalogLoadWarning.make({
                  kind: "stale",
                  sourceUrl: fallback.entry.sourceUrl,
                  lastValidatedAt: fallback.entry.validatedAt,
                  message: `Using cached catalog from ${fallback.entry.sourceUrl}; last validated at ${fallback.entry.validatedAt} ms since epoch.`,
                }),
              }),
            };
          }),
        ),
      );
    }).pipe(
      Effect.mapError(
        (issue) =>
          new CatalogLoadError({
            reason: issue.reason,
            sourceUrl,
            message: issue.message,
            cause: issue.cause,
          }),
      ),
    );

  const persist = (freshness: DocumentFreshness) =>
    DocumentFreshness.$match(freshness, {
      current: ({ entry }) =>
        cache.write(entry).pipe(
          Effect.timeout(CATALOG_TIMEOUT_MILLIS),
          Effect.as(undefined),
          Effect.orElseSucceed(() => persistenceWarning(entry)),
        ),
      cached: ({ warning }) => Effect.succeed(warning),
    }).pipe(Effect.map((warning) => describeLoad(freshness, warning)));

  const loadSource = Effect.fnUntraced(
    function* (
      source: CatalogSource,
      officialUrl: string,
      legacyUrl: string | undefined,
    ) {
      const sourceUrl =
        "url" in source ? source.url : yield* decodeSourceUrl(officialUrl);

      const legacySourceUrl =
        "url" in source || legacyUrl === undefined
          ? undefined
          : yield* decodeSourceUrl(legacyUrl);

      const { value: document, freshness } = yield* loadDocument(
        sourceUrl,
        legacySourceUrl,
      );

      const staleWarning = DocumentFreshness.$is("cached")(freshness)
        ? freshness.warning
        : undefined;

      return {
        document,
        freshness,
        source: LoadedCatalogSource.make({
          name: source.name,
          requires: document.requires ?? [],
          ...describeLoad(freshness, staleWarning),
        }),
      };
    },
    (effect, source) =>
      effect.pipe(
        Effect.mapError(
          (error) =>
            new CatalogLoadError({
              reason: error.reason,
              sourceUrl: error.sourceUrl,
              sourceName: source.name,
              message: `Could not load catalog source ${source.name}.`,
              cause: error,
            }),
        ),
      ),
  );

  const loadSources = Effect.fn("CatalogLoader.loadSources")(function* ({
    sources,
    officialUrl,
  }: Parameters<CatalogLoader["Service"]["loadSources"]>[0]) {
    const legacyUrl = unqualifiedOfficialUrl(officialUrl);

    const officialAlias = selectsOfficialCatalog(sources)
      ? sources.find(
          (source) =>
            "url" in source &&
            (source.url === officialUrl || source.url === legacyUrl),
        )
      : undefined;

    if (officialAlias !== undefined)
      return yield* new CatalogLoadError({
        reason: new CatalogSourceInvalid(),
        sourceUrl: officialUrl,
        sourceName: officialAlias.name,
        message: `Catalog source ${officialAlias.name} repeats the official catalog URL; select it once as official.`,
      });

    const results = yield* Effect.forEach(
      sources,
      (source) => Effect.result(loadSource(source, officialUrl, legacyUrl)),
      { concurrency: "unbounded" },
    );

    // Report the first failure in selection order, however the fetches raced.
    const failed = results.find(Result.isFailure);

    if (failed !== undefined) return yield* failed.failure;

    const loaded = results
      .filter(Result.isSuccess)
      .map((result) => result.success);

    const catalog = yield* CatalogReader.makeFromFragments(
      loaded.map(({ document }) => document),
      {
        allowFinalizeScripts: true,
        sources: loaded.map(({ document, source }) => ({
          name: source.name,
          requires: document.requires ?? [],
        })),
      },
    ).pipe(
      Effect.mapError(
        (error: CatalogValidationError) =>
          new CatalogCompositionError({
            issues: error.details,
            sources: loaded.map(({ source }) => source),
            cause: error,
          }),
      ),
    );

    const persisted = yield* Effect.forEach(loaded, ({ source, freshness }) =>
      persist(freshness).pipe(
        Effect.map((loadedSource) =>
          LoadedCatalogSource.make({ ...source, ...loadedSource }),
        ),
      ),
    );

    return { catalog, sources: persisted };
  });

  return { loadSources };
});
