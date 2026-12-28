import { Order } from "effect";
import type { GraphData, GraphNode } from "./data";
import { supportedTargets } from "./layout";

const moduleNeighbors = (graph: GraphData) => {
  const modules = new Set(
    graph.nodes.filter(({ kind }) => kind === "module").map(({ id }) => id),
  );

  const neighbors = new Map<string, Set<string>>();

  for (const { source, target } of graph.links) {
    if (!modules.has(source) || !modules.has(target)) continue;

    for (const [from, to] of [
      [source, target],
      [target, source],
    ] as const) {
      const adjacent = neighbors.get(from) ?? new Set<string>();
      adjacent.add(to);
      neighbors.set(from, adjacent);
    }
  }

  return neighbors;
};

const internalComponents = (
  internals: ReadonlySet<string>,
  adjacency: ReadonlyMap<string, Set<string>>,
) => {
  const unseen = new Set(internals);

  const takeComponent = (start: string) => {
    const members = [start];
    const boundary = new Set<string>();
    unseen.delete(start);

    for (const id of members) {
      for (const neighbor of adjacency.get(id) ?? []) {
        if (unseen.delete(neighbor)) members.push(neighbor);

        if (!internals.has(neighbor)) boundary.add(neighbor);
      }
    }

    return { members, boundary };
  };

  const components = [];

  for (const start of unseen) components.push(takeComponent(start));

  return components;
};

const findBundles = (graph: GraphData) => {
  const internals = new Set(
    graph.nodes
      .filter(({ kind, internal }) => kind === "module" && internal)
      .map(({ id }) => id),
  );

  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const supports = supportedTargets(graph.links);

  const signature = (id: string) =>
    JSON.stringify([...(supports.get(id) ?? [])].sort(Order.String));

  const eligible = internalComponents(
    internals,
    moduleNeighbors(graph),
  ).flatMap(({ members, boundary }) => {
    const root = [...boundary][0] ?? [...members].sort(Order.String)[0];

    if (!root || boundary.size > 1 || !supports.get(root)?.size) return [];

    return members.every(
      (id) =>
        signature(id) === signature(root) &&
        byId.get(id)?.source === byId.get(root)?.source,
    )
      ? [{ root, members }]
      : [];
  });

  const representative = new Map<string, string>();
  const bundles = new Map<string, Array<GraphNode>>();

  for (const { root, members } of eligible) {
    const hidden = members.flatMap((id) => {
      const node = byId.get(id);

      return id !== root && node ? [node] : [];
    });

    if (hidden.length === 0) continue;

    for (const { id } of hidden) representative.set(id, root);
    bundles.set(root, [...(bundles.get(root) ?? []), ...hidden]);
  }

  return { bundles, representative };
};

const remapLinks = (
  links: GraphData["links"],
  representative: ReadonlyMap<string, string>,
) => {
  const unique = new Map<string, GraphData["links"][number]>();

  for (const link of links) {
    const source = representative.get(link.source) ?? link.source;
    const target = representative.get(link.target) ?? link.target;

    if (source === target && (source !== link.source || target !== link.target))
      continue;
    unique.set(JSON.stringify([source, target, link.kind]), {
      ...link,
      source,
      target,
    });
  }

  return [...unique.values()];
};

export const bundleInternalBranches = (graph: GraphData) => {
  const { bundles, representative } = findBundles(graph);

  if (!representative.size) return { graph, bundles, representative };

  return {
    graph: {
      nodes: graph.nodes.filter(({ id }) => !representative.has(id)),
      links: remapLinks(graph.links, representative),
    },
    bundles,
    representative,
  };
};
