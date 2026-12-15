import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import authorCatalog from "./index";

/** Validate the registry project against the local Official catalog without publishing its definitions. */
const buildAuthorCatalog = authorCatalog.pipe(
  Effect.provideService(Catalog.EntryDirectory, import.meta.dirname),
);

/** The author v1 catalog document as published JSON. */
export const exportAuthorCatalog = buildAuthorCatalog.pipe(
  Effect.map(({ json }) => json),
);

/** Where `bun run build` writes the document for static hosting. */
export const publishedAuthorCatalogUrl = new URL(
  "../dist/registry/v1/author.json",
  import.meta.url,
);
