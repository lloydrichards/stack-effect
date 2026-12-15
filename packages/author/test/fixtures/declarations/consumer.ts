import type * as Catalog from "@stack-effect/author";
import type { Effect, FileSystem, Path, Types } from "effect";
import type { Generator, feature, entry, guide } from "./feature.js";

type Assert<T extends true> = T;

export type GeneratedGuide = Assert<
  Types.Equals<typeof guide, Catalog.ModuleDeclaration<Generator>>
>;

export type PublisherFeature = Assert<
  Types.Equals<
    typeof feature,
    Effect.Effect<void, never, Catalog.Registration<Generator>>
  >
>;

export type PublisherEntry = Assert<
  Types.Equals<
    typeof entry,
    Effect.Effect<
      Catalog.BuildCatalogResult,
      Catalog.CatalogBuildError,
      FileSystem.FileSystem | Path.Path | Catalog.EntryDirectory | Generator
    >
  >
>;
