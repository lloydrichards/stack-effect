/** Link a catalog to Official and load the document used to resolve its references. */
import { decodeDocument } from "@repo/catalog/Protocol";
import {
  type CatalogDocument,
  OFFICIAL_CATALOG_URL,
} from "@repo/domain/Catalog";
import { Effect, Schema } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import type { ModuleRef, TargetRef } from "./Define";
import { brand } from "./internal/contract";
import { sourceCatalog, targetRef } from "./internal/selectors";

export { OFFICIAL_CATALOG_URL };

/**
 * The Official catalog could not be fetched or decoded. Read `error.url` for the
 * requested URL and `error.message` for the summary. When available, `error.cause`
 * contains the underlying request or validation error.
 */
export class OfficialCatalogUnavailable extends Schema.TaggedError<
  OfficialCatalogUnavailable,
  { readonly brand: unique symbol }
>()("OfficialCatalogUnavailable", {
  url: Schema.String,
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}

/**
 * Fetch the official catalog so a catalog that declares `requires:
 * ["official"]` can be validated against it. The caller provides the
 * HttpClient, such as `FetchHttpClient.layer`, so builds stay testable offline.
 */
export const loadOfficialCatalog: (
  url?: string,
) => Effect.Effect<
  CatalogDocument,
  OfficialCatalogUnavailable,
  HttpClient.HttpClient
> = Effect.fn("Authoring.loadOfficialCatalog")(function* (
  url: string = OFFICIAL_CATALOG_URL,
) {
  const client = yield* HttpClient.HttpClient;
  const message = `Could not load the official catalog from ${url}`;

  const json = yield* client
    .get(url, { headers: { accept: "application/json" } })
    .pipe(
      Effect.flatMap(HttpClientResponse.filterStatusOk),
      Effect.flatMap((response) => response.json),
      Effect.mapError(
        (cause) => new OfficialCatalogUnavailable({ url, message, cause }),
      ),
    );

  return yield* decodeDocument(json).pipe(
    Effect.mapError(
      (cause) => new OfficialCatalogUnavailable({ url, message, cause }),
    ),
  ) satisfies Effect.Effect<CatalogDocument, OfficialCatalogUnavailable>;
});

type ExternalCatalog = {
  target(kind: string): TargetRef;
  module(id: string): ModuleRef;
};

/**
 * Use `const official = external("official")` to reference a linked catalog.
 * `official.target(kind)` returns a `TargetRef`, such as `official.target("client-react")`.
 * `official.module(id)` returns a `ModuleRef`, such as `official.module("server-http-api")`.
 * Both resolve against the same Official document during the build.
 */
export const external = (source: "official"): ExternalCatalog => ({
  target: (kind) => targetRef(kind, { [sourceCatalog]: source }),
  module: (id) => ({ [brand]: "module-ref", [sourceCatalog]: source, id }),
});
