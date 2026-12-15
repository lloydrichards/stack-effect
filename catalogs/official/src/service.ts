import { NodeServices } from "@effect/platform-node";
import { CatalogReader } from "@repo/catalog/Catalog";
import * as Catalog from "@stack-effect/author";
import { Effect, Layer } from "effect";
import officialCatalog from "./index";

/** Build the repository entry point with the same root as the CLI loader. */
export const buildOfficialCatalog = officialCatalog.pipe(
  Effect.provideService(Catalog.EntryDirectory, import.meta.dirname),
);

/** The official v1 catalog document as published JSON. */
export const exportOfficialCatalog = buildOfficialCatalog.pipe(
  Effect.map(({ json }) => json),
);

/**
 * A CatalogReader over the local official definitions plus extra fragments,
 * with only the official document trusted for Finalize.
 */
export const officialCatalogLayerWith = (fragments: ReadonlyArray<unknown>) =>
  Layer.unwrap(
    buildOfficialCatalog.pipe(
      Effect.map(({ document }) =>
        CatalogReader.fromFragments([document, ...fragments], {
          allowFinalizeScripts: true,
        }),
      ),
    ),
  ).pipe(Layer.provide(NodeServices.layer));

export const OfficialCatalogLayer = officialCatalogLayerWith([]);

/** Where `bun run build` writes the published document for static hosting. */
export const publishedCatalogUrl = new URL(
  "../dist/registry/v1/catalog.json",
  import.meta.url,
);
