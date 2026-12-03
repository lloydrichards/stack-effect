import {
  type CatalogSources,
  defaultCatalogSources,
  isCustomCatalogSource,
  type LoadedCatalogSource,
} from "@repo/domain/Catalog";
import { Array as Arr, Context, Option } from "effect";

/** The catalog sources a command resolved and loaded before any other work. */
type ResolvedCatalogSelection = {
  /** Sources init and create save: --catalog, or init's existing saved set. */
  readonly explicit: Option.Option<CatalogSources>;
  readonly sources: CatalogSources;
  readonly loaded: ReadonlyArray<LoadedCatalogSource>;
};

export const CatalogSelection = Context.Reference<ResolvedCatalogSelection>(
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

/**
 * Every Finalize script needs --trust once a custom catalog is loaded. Official
 * steps such as install or Git hooks run package.json scripts it may have written.
 */
export const needsTrust = (
  scripts: ReadonlyArray<{ readonly source?: string | undefined }>,
  loaded: ReadonlyArray<LoadedCatalogSource>,
) =>
  loaded.some(({ name }) => isCustomCatalogSource(name)) ||
  scripts.some(({ source }) => isCustomCatalogSource(source));

/** Why scripts wait for --trust: one line per custom source, then the project-code rule. */
export const trustNotes = (
  scripts: ReadonlyArray<{ readonly source?: string | undefined }>,
  loaded: ReadonlyArray<LoadedCatalogSource>,
) =>
  scripts.length === 0 || !needsTrust(scripts, loaded)
    ? []
    : [
        ...customSourcesOf(scripts).map(
          (source) =>
            `${sourceLabel(loaded, source)}: finalize scripts from this catalog run only with --trust.`,
        ),
        "With a custom catalog loaded, every Finalize script can run project code that catalog wrote, so none run without --trust. Review the project, then run them yourself.",
      ];
