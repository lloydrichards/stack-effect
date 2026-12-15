import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import labsCatalog from "./index";

/** Build Labs from the repository entry point with local Official validation. */
export const buildLabsCatalog = labsCatalog.pipe(
  Effect.provideService(Catalog.EntryDirectory, import.meta.dirname),
);

/** The Labs v1 catalog document as published JSON. */
export const exportLabsCatalog = buildLabsCatalog.pipe(
  Effect.map(({ json }) => json),
);

/** Where `bun run build` writes the document for static hosting. */
export const publishedLabsCatalogUrl = new URL(
  "../dist/registry/v1/labs.json",
  import.meta.url,
);
