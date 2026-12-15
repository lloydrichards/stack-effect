/**
 * {@link external} creates references to Official targets and modules.
 * A linked build checks those references against a local Official document
 * or one fetched by {@link loadOfficialCatalog}.
 */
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

export {
  /**
   * The URL of the published Official v1 catalog. {@link loadOfficialCatalog}
   * uses this URL by default.
   */
  OFFICIAL_CATALOG_URL,
};

/**
 * {@link loadOfficialCatalog} failed to fetch or decode a catalog. `url` is
 * the requested URL and `message` summarizes the failure. When present,
 * `cause` holds the HTTP, JSON, or catalog validation error.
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
 * Fetches a v1 catalog with the caller's `HttpClient` and checks its format
 * and required capabilities. The URL defaults to {@link OFFICIAL_CATALOG_URL}.
 *
 * **Details**
 *
 * The loader expects a successful HTTP response with a JSON body. A request
 * or decoding failure raises {@link OfficialCatalogUnavailable}. The linked
 * build checks the document's ID and resolves references.
 *
 * **Example**
 *
 * ```ts
 * import { loadOfficialCatalog } from "@stack-effect/author/Official"
 * import { Effect } from "effect"
 * import { FetchHttpClient } from "effect/http"
 *
 * // Pass this Effect as the official option to defer the request until linking.
 * const official = loadOfficialCatalog().pipe(
 *   Effect.provide(FetchHttpClient.layer),
 * )
 * ```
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
 * Returns helpers for referencing Official definitions. `target(kind)` returns
 * a {@link TargetRef} and `module(id)` returns a {@link ModuleRef}.
 *
 * **Details**
 *
 * A registered declaration that uses either reference links Official.
 * The build resolves explicit references only in the `official` document
 * supplied to `define`. A bare ID alone does not link Official.
 *
 * The extension publishes `requires: ["official"]` and its own definitions.
 * Developers select both catalogs when they scaffold a project.
 *
 * **Example**
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 * import { Effect } from "effect"
 *
 * // Validate against the Official entry in a sibling directory.
 * const entry = new URL("../official/src/index.ts", import.meta.url)
 * const official = Catalog.buildEntry(entry).pipe(
 *   Effect.map(({ document }) => document),
 * )
 * const Official = Catalog.external("official")
 * const notes = Catalog.module("api-notes", {
 *   title: "API notes",
 *   description: "Document the server's health endpoint",
 *   on: [Official.target("server")],
 *   dependencies: [Catalog.requiresModule(Official.module("server-http-api"))],
 *   contributions: [Catalog.file(Catalog.targetPath("API.md"), "GET / checks server health.")],
 * })
 *
 * export default Catalog.define("acme", { official }, notes).pipe(
 *   Effect.provide(Catalog.BuildRoot.layer(".")),
 * )
 * ```
 */
export const external = (source: "official"): ExternalCatalog => ({
  target: (kind) => targetRef(kind, { [sourceCatalog]: source }),
  module: (id) => ({ [brand]: "module-ref", [sourceCatalog]: source, id }),
});
