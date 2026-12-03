import {
  CatalogSources,
  defaultCatalogSources,
  formatCatalogSources,
  LABS_CATALOG_URL,
  sameCatalogSources,
} from "@repo/domain/Catalog";
import type { StackConfig } from "@repo/domain/StackConfig";
import { Effect, Option, Schema } from "effect";
import { CONFIG_FILENAME } from "../service/ConfigureService";

/** A --catalog selection the CLI refuses before loading any catalog. */
class CatalogSelectionError extends Schema.TaggedError<
  CatalogSelectionError,
  { readonly brand: unique symbol }
>()("CatalogSelectionError", {
  reason: Schema.Literals(["invalidFlag", "mismatch"]),
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}

const parseCatalogFlag = (entry: string) => {
  const separator = entry.indexOf("=");

  if (separator !== -1)
    return Effect.succeed({
      name: entry.slice(0, separator),
      url: entry.slice(separator + 1),
    });

  if (entry === "labs")
    return Effect.succeed({ name: entry, url: LABS_CATALOG_URL });

  return entry === "official"
    ? Effect.succeed({ name: entry })
    : Effect.fail(
        new CatalogSelectionError({
          reason: "invalidFlag",
          message: `Invalid --catalog "${entry}": use "official", "labs", or <name>=<url>.`,
        }),
      );
};

/** Parse repeated `--catalog official` / `--catalog labs` / `--catalog <name>=<url>` values. */
const parseCatalogFlags = Effect.fn("parseCatalogFlags")(function* (
  values: Option.Option<ReadonlyArray<string>>,
) {
  if (Option.isNone(values)) return Option.none<CatalogSources>();
  const raw = yield* Effect.forEach(values.value, parseCatalogFlag);

  const sources = yield* Schema.decodeUnknownEffect(CatalogSources)(raw).pipe(
    Effect.mapError(
      (error) =>
        new CatalogSelectionError({
          reason: "invalidFlag",
          message: "Invalid --catalog selection",
          cause: error,
        }),
    ),
  );

  return Option.some(sources);
});

/**
 * `init` and `create`: flags define the exact set. Without flags a project's
 * saved set is kept, so re-initialising never drops it; otherwise official only.
 */
export const selectionFromFlags = <E, R>(
  values: Option.Option<ReadonlyArray<string>>,
  saved: Effect.Effect<Option.Option<StackConfig>, E, R>,
) =>
  Effect.gen(function* () {
    const flags = yield* parseCatalogFlags(values);

    const explicit = Option.isSome(flags)
      ? flags
      : Option.flatMap(yield* saved, (config) =>
          Option.fromUndefinedOr(config.catalogs),
        );

    return {
      explicit,
      sources: Option.getOrElse(explicit, () => defaultCatalogSources),
    };
  });

/** Existing projects use their saved set; a differing --catalog set is an error. */
export const selectionFromProject = <E, R>(
  values: Option.Option<ReadonlyArray<string>>,
  config: Effect.Effect<Option.Option<StackConfig>, E, R>,
) =>
  Effect.gen(function* () {
    const explicit = yield* parseCatalogFlags(values);
    const saved = yield* config;
    const savedSources = Option.map(saved, (value) => value.catalogSources);

    if (
      Option.isSome(explicit) &&
      Option.isSome(savedSources) &&
      !sameCatalogSources(explicit.value, savedSources.value)
    )
      return yield* new CatalogSelectionError({
        reason: "mismatch",
        message: `--catalog selects ${formatCatalogSources(explicit.value)}, but ${CONFIG_FILENAME} saves ${formatCatalogSources(savedSources.value)}. Edit "catalogs" in ${CONFIG_FILENAME} to change sources.`,
      });

    return {
      explicit,
      sources: Option.getOrElse(
        Option.orElse(explicit, () => savedSources),
        () => defaultCatalogSources,
      ),
    };
  });
