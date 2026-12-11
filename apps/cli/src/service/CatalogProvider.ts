import { CatalogReader } from "@repo/catalog/Catalog";
import {
  type CatalogSources,
  isCustomCatalogSource,
  OFFICIAL_CATALOG_SOURCE,
  OFFICIAL_CATALOG_URL,
  type CatalogCompositionError,
  CatalogLoadError,
  CatalogSourceInvalid,
  type LoadedCatalogSource,
} from "@repo/domain/Catalog";
import { CatalogLoader, type LoadedCatalogSet } from "@repo/scaffold/Catalog";
import { Console, Context, DateTime, Effect, Layer } from "effect";

const isoTime = (millis: number) =>
  DateTime.formatIso(DateTime.makeUnsafe(millis));

/** One stderr line per source keeps stdout machine-readable. */
const warnAbout = ({ name, sourceUrl, warning }: LoadedCatalogSource) =>
  warning === undefined
    ? Effect.void
    : Console.error(
        warning.kind === "stale"
          ? `catalog ${name} (${sourceUrl}): using cached data last validated at ${isoTime(warning.lastValidatedAt)}.`
          : `catalog ${name} (${sourceUrl}): current, but it could not be cached (validated at ${isoTime(warning.lastValidatedAt)}).`,
      );

export class CatalogProvider extends Context.Service<
  CatalogProvider,
  {
    readonly load: (
      sources: CatalogSources,
    ) => Effect.Effect<
      LoadedCatalogSet,
      CatalogLoadError | CatalogCompositionError
    >;
  }
>()("CatalogProvider") {
  static readonly official = Layer.effect(
    this,
    Effect.gen(function* () {
      const loader = yield* CatalogLoader;

      return {
        load: Effect.fn("CatalogProvider.load")((sources) =>
          loader
            .loadSources({ sources, officialUrl: OFFICIAL_CATALOG_URL })
            .pipe(
              Effect.tap(({ sources }) => Effect.forEach(sources, warnAbout)),
            ),
        ),
      };
    }),
  );

  /** Local definitions for repository authoring; only the official source exists. */
  static readonly authoring = Layer.effect(
    this,
    Effect.gen(function* () {
      const catalog = yield* CatalogReader;

      return {
        load: Effect.fn("CatalogProvider.load")(
          (
            sources: CatalogSources,
          ): Effect.Effect<LoadedCatalogSet, CatalogLoadError> =>
            sources.every((source) => !isCustomCatalogSource(source.name))
              ? Effect.succeed({
                  catalog,
                  sources: [
                    {
                      name: OFFICIAL_CATALOG_SOURCE,
                      sourceUrl: "local:authoring",
                      requires: [],
                      digest: "",
                      freshness: "current" as const,
                    },
                  ],
                })
              : Effect.fail(
                  new CatalogLoadError({
                    reason: new CatalogSourceInvalid(),
                    sourceUrl: "local:authoring",
                    message:
                      "The authoring entrypoint only provides its bundled local catalog definitions.",
                  }),
                ),
        ),
      };
    }),
  );
}
