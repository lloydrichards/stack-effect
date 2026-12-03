import { catalogChainLayout } from "../components/catalog-graph/chain-layout";
import type { GraphData } from "../components/catalog-graph/data";
import type { ForceSettings } from "../components/catalog-graph/debug-forces";
import { bundleInternalBranches } from "../components/catalog-graph/internal-bundles";
import {
  catalogPositions,
  templateDomain,
} from "../components/catalog-graph/layout";

export type LayoutRequest = {
  catalog: GraphData;
  sources: ReadonlyArray<string>;
  debug?: { settings: ForceSettings; vectors: boolean } | undefined;
};

const layout = ({ catalog, sources, debug }: LayoutRequest) => {
  const bundled = bundleInternalBranches(catalog);
  const { graph } = bundled;
  const domain = templateDomain(graph.nodes);

  return {
    ...bundled,
    domain,
    chains: catalogChainLayout(
      graph,
      catalogPositions(graph, sources, domain),
      bundled.bundles,
      debug,
    ),
  };
};

export type CatalogLayout = ReturnType<typeof layout>;

self.onmessage = ({ data }: MessageEvent<LayoutRequest>) => {
  self.postMessage(layout(data));
};
