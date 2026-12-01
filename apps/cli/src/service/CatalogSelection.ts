import {
  type CatalogSources,
  defaultCatalogSources,
  isCustomCatalogSource,
  type LoadedCatalogSource,
} from "@repo/domain/Catalog";
import { Array as Arr, Context, Option } from "effect";

/** The catalog sources a command resolved and loaded before any other work. */
type CatalogSelectionShape = {
  /** Sources init and create save: --catalog, or init's existing saved set. */
  readonly explicit: Option.Option<CatalogSources>;
  readonly sources: CatalogSources;
  readonly loaded: ReadonlyArray<LoadedCatalogSource>;
};

export const CatalogSelection = Context.Reference<CatalogSelectionShape>(
  "stack-effect/CatalogSelection",
  {
    defaultValue: () => ({
      explicit: Option.none(),
      sources: defaultCatalogSources,
      loaded: [],
    }),
  },
);

export const customSourcesOf = (
  scripts: ReadonlyArray<{ readonly source?: string | undefined }>,
) =>
  Arr.dedupe(
    scripts.flatMap(({ source }) =>
      source !== undefined && isCustomCatalogSource(source) ? [source] : [],
    ),
  );

export const sourceLabel = (
  loaded: ReadonlyArray<LoadedCatalogSource>,
  source: string,
) =>
  `catalog ${source} (${
    loaded.find((entry) => entry.name === source)?.sourceUrl ?? "unknown URL"
  })`;

type TrustScript = {
  readonly source?: string | undefined;
  readonly phase: string;
};

const loadsCustomCatalog = (loaded: ReadonlyArray<LoadedCatalogSource>) =>
  loaded.some(({ name }) => isCustomCatalogSource(name));

/**
 * Custom catalog scripts need --trust. So do install, lint, and format once a
 * custom catalog is loaded, because they run package.json scripts it may have written.
 */
export const needsTrust = (
  script: TrustScript,
  loaded: ReadonlyArray<LoadedCatalogSource>,
) =>
  isCustomCatalogSource(script.source) ||
  (script.phase === "config" && loadsCustomCatalog(loaded));

/** One line per custom source whose scripts wait for --trust. */
export const trustNotes = (
  scripts: ReadonlyArray<TrustScript>,
  loaded: ReadonlyArray<LoadedCatalogSource>,
) => [
  ...customSourcesOf(scripts).map(
    (source) =>
      `${sourceLabel(loaded, source)}: finalize scripts from this catalog run only with --trust.`,
  ),
  ...(scripts.some((script) => script.phase === "config") &&
  loadsCustomCatalog(loaded)
    ? [
        "Install, lint, and format run package.json scripts that custom catalogs can write, so they run only with --trust. Review the project, then run them yourself.",
      ]
    : []),
];
