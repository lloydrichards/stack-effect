import { type CatalogSources, Contribution } from "@repo/domain/Catalog";
import { CatalogLoader } from "@repo/scaffold/Catalog";
import { Effect, Graph, Option, Predicate } from "effect";
import { registryUrl } from "~/workers/recipe-builder/registry-url";

export type GraphNode = {
  id: string;
  title: string;
  description?: string;
  source?: string | undefined;
  kind: "target" | "module";
  internal?: boolean;
  templateLines: number;
};

export type GraphLink = { source: string; target: string; kind: string };

export type GraphData = { nodes: Array<GraphNode>; links: Array<GraphLink> };

export const catalogUrls = (origin: string) => ({
  official: registryUrl(origin, import.meta.env.BASE_URL),
  labs: registryUrl(origin, import.meta.env.BASE_URL, "labs"),
  author: registryUrl(origin, import.meta.env.BASE_URL, "author"),
});

export const catalogNodeId = (kind: GraphNode["kind"], id: string) =>
  `${kind}:${id}`;

const readCatalogGraph = Effect.fnUntraced(function* (
  sources: CatalogSources,
  officialUrl: string,
) {
  const loader = yield* CatalogLoader;

  const loaded = yield* loader.loadSources({
    sources,
    officialUrl,
  });

  const graph = loaded.catalog.toGraph;

  const byIndex = new Map(
    [...Graph.entries(Graph.nodes(graph))].map(([index, node]) => {
      const { title, description, contributions } = node.definition;

      const templateLines = contributions.reduce((total, contribution) => {
        if (!Contribution.guards.file(contribution)) return total;
        const contents = contribution.contents.replace(/(?:\r\n|\r|\n)$/, "");

        return (
          total +
          (contribution.contents ? contents.split(/\r\n|\r|\n/).length : 0)
        );
      }, 0);

      const subject = Predicate.isTagged(node, "target")
        ? { _tag: node._tag, kind: node.definition.kind }
        : { _tag: node._tag, id: node.definition.id };

      const key = Predicate.isTagged(subject, "target")
        ? subject.kind
        : subject.id;

      const id = catalogNodeId(node._tag, key);

      return [
        index,
        {
          id,
          kind: node._tag,
          title: title ?? key,
          description,
          templateLines,
          internal: node.definition.visibility === "internal",
          source: Option.getOrUndefined(loaded.catalog.getSource(subject)),
        } satisfies GraphNode,
      ] as const;
    }),
  );

  const targetRequirements = [...Graph.values(Graph.nodes(graph))].flatMap(
    (node) =>
      Predicate.isTagged(node, "target")
        ? (node.definition.requiredModules ?? []).map((id) => ({
            source: catalogNodeId("target", node.definition.kind),
            target: catalogNodeId("module", id),
            kind: "requiredModule",
          }))
        : [],
  );

  const catalog: GraphData = {
    nodes: [...byIndex.values()],
    links: [
      ...[...Graph.entries(Graph.edges(graph))].flatMap(([, edge]) => {
        const source = byIndex.get(edge.source);
        const target = byIndex.get(edge.target);

        return source && target
          ? [{ source: source.id, target: target.id, kind: edge.data }]
          : [];
      }),
      ...targetRequirements,
    ],
  };

  return { loaded, catalog };
});

export const loadExplorerGraph = (
  sources: CatalogSources,
  officialUrl: string,
) =>
  readCatalogGraph(sources, officialUrl).pipe(
    Effect.map(({ catalog, loaded }) => ({ catalog, sources: loaded.sources })),
  );
