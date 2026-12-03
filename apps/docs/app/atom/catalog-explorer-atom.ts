import type { CatalogSources } from "@repo/domain/Catalog";
import { Effect, Schema } from "effect";
import { Atom } from "effect/reactivity";
import { loadExplorerGraph } from "../components/catalog-graph/data";
import { browserCatalogLoader } from "../workers/browser-catalog-loader";
import type {
  CatalogLayout,
  LayoutRequest,
} from "../workers/catalog-layout.worker";

const runtime = Atom.runtime(browserCatalogLoader);

class CatalogLayoutError extends Schema.TaggedError<
  CatalogLayoutError,
  { readonly brand: unique symbol }
>()("CatalogLayoutError", {
  message: Schema.String,
  cause: Schema.optionalKey(Schema.Defect()),
}) {}

const layoutCatalog = (input: LayoutRequest) =>
  Effect.acquireUseRelease(
    Effect.try({
      try: () =>
        new Worker(
          new URL("../workers/catalog-layout.worker.ts", import.meta.url),
          {
            type: "module",
          },
        ),
      catch: (cause) =>
        new CatalogLayoutError({
          message: "Could not start the catalog layout worker.",
          cause,
        }),
    }),
    (worker) =>
      Effect.callback<CatalogLayout, CatalogLayoutError>((resume) => {
        worker.onmessage = ({ data }: MessageEvent<CatalogLayout>) =>
          resume(Effect.succeed(data));

        const fail = () =>
          resume(
            Effect.fail(
              new CatalogLayoutError({
                message: "Could not lay out the catalog graph.",
              }),
            ),
          );

        worker.onerror = fail;
        worker.onmessageerror = fail;

        try {
          worker.postMessage(input);
        } catch (cause) {
          resume(
            Effect.fail(
              new CatalogLayoutError({
                message: "Could not send the catalog to the layout worker.",
                cause,
              }),
            ),
          );
        }
      }),
    (worker) => Effect.sync(() => worker.terminate()),
  );

export const explorerSourcesAtom = (
  sources: CatalogSources | undefined,
  officialUrl: string,
) =>
  runtime.atom(
    sources ? loadExplorerGraph(sources, officialUrl) : Effect.undefined,
  );

export const catalogExplorerAtom = (
  sources: ReturnType<typeof explorerSourcesAtom>,
  order: ReadonlyArray<string>,
  debug?: LayoutRequest["debug"],
) =>
  runtime.atom((get) =>
    Effect.gen(function* () {
      const graph = yield* get.result(sources, { suspendOnWaiting: true });

      if (!graph) return undefined;

      const layout = yield* layoutCatalog({
        catalog: graph.catalog,
        sources: order,
        debug,
      });

      return { ...graph, layout };
    }),
  );
