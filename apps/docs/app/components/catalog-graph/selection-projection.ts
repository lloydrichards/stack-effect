import { Order } from "effect";
import type { GraphData, GraphLink, GraphNode } from "./data";

export const indexSelectionEdges = (links: ReadonlyArray<GraphLink>) => {
  const adjacent = new Map<string, Array<GraphLink>>();

  for (const link of links) {
    for (const id of [link.source, link.target]) {
      const edges = adjacent.get(id) ?? [];
      edges.push(link);
      adjacent.set(id, edges);
    }
  }

  return adjacent;
};

type PathStep = { node: string; link: GraphLink };

type SelectionEdges = ReadonlyMap<string, Array<GraphLink>>;

const componentPaths = (
  adjacent: SelectionEdges,
  root: string,
  visited: Set<string>,
) => {
  const queue = [root];
  const previous = new Map<string, PathStep>();
  visited.add(root);

  for (const node of queue) {
    for (const link of adjacent.get(node) ?? []) {
      const next = link.source === node ? link.target : link.source;

      if (visited.has(next)) continue;
      visited.add(next);
      previous.set(next, { node, link });
      queue.push(next);
    }
  }

  return previous;
};

const pathFromRoot = (previous: ReadonlyMap<string, PathStep>, id: string) => {
  const path: Array<GraphLink> = [];

  for (let step = previous.get(id); step; step = previous.get(step.node)) {
    path.push(step.link);
  }

  return path.toReversed();
};

export const selectionPaths = (
  adjacent: SelectionEdges,
  ids: ReadonlySet<string>,
) => {
  const paths = new Set<GraphLink>();

  if (ids.size < 2) return paths;
  const ordered = [...ids].sort(Order.String);
  const visited = new Set<string>();

  for (const root of ordered) {
    if (visited.has(root)) continue;
    const previous = componentPaths(adjacent, root, visited);

    for (const id of ordered) {
      for (const link of pathFromRoot(previous, id)) paths.add(link);
    }
  }

  return paths;
};

const orientRoutes = (
  pathLinks: ReadonlySet<GraphLink>,
  selected: ReadonlySet<string>,
  connect: (parent: string, child: string, link: GraphLink) => void,
) => {
  // Canvas routes can cross support links in either direction. Orient those
  // links from a selected endpoint before attaching the dependency branches.
  const route = new Map<string, Array<GraphLink>>();

  for (const link of pathLinks) {
    const { source, target } = link;
    route.set(source, [...(route.get(source) ?? []), link]);
    route.set(target, [...(route.get(target) ?? []), link]);
  }

  const visited = new Set<string>();

  const visit = (root: string) => {
    const queue = [root];
    visited.add(root);

    for (const parent of queue) {
      for (const link of route.get(parent) ?? []) {
        const child = link.source === parent ? link.target : link.source;

        if (visited.has(child)) continue;
        visited.add(child);
        connect(parent, child, link);
        queue.push(child);
      }
    }
  };

  for (const root of [...selected].sort(Order.String)) {
    if (route.has(root) && !visited.has(root)) visit(root);
  }

  return visited;
};

const childrenByParent = (
  graph: GraphData,
  pathLinks: ReadonlySet<GraphLink>,
  selected: ReadonlySet<string>,
) => {
  const children = new Map<string, Map<string, GraphLink>>();

  const add = (parent: string, child: string, link: GraphLink) => {
    const siblings = children.get(parent) ?? new Map<string, GraphLink>();

    if (!siblings.has(child) || link.kind === "supportedOn")
      siblings.set(child, link);
    children.set(parent, siblings);
  };

  const visited = orientRoutes(pathLinks, selected, add);

  for (const link of graph.links) {
    if (pathLinks.has(link)) continue;
    const { source, target, kind } = link;

    if (pathLinks.size > 0 && kind !== "requiredModule") continue;

    const [parent, child] =
      kind === "supportedOn" || kind === "childOf"
        ? [target, source]
        : [source, target];

    if (!visited.has(child)) add(parent, child, link);
  }

  return children;
};

// Reachability follows requirements only. Support and containment still appear in the induced graph.
export const withRequirements = (
  links: GraphData["links"],
  selected: ReadonlySet<string>,
) => {
  const ids = new Set(selected);

  for (const id of ids) {
    for (const link of links) {
      if (link.source === id && link.kind === "requiredModule")
        ids.add(link.target);
    }
  }

  return ids;
};

const isolate = (graph: GraphData, ids: ReadonlySet<string>): GraphData => ({
  nodes: graph.nodes.filter(({ id }) => ids.has(id)),
  links: graph.links.filter(
    ({ source, target }) => ids.has(source) && ids.has(target),
  ),
});

export type Branch = {
  node: GraphNode;
  onPath: boolean;
  dependency: boolean;
  incoming: GraphLink | undefined;
  children: Array<Branch>;
};

const projectTree = (
  graph: GraphData,
  pathLinks: ReadonlySet<GraphLink>,
  selected: ReadonlySet<string>,
) => {
  const children = childrenByParent(graph, pathLinks, selected);

  const hasParent = new Set(
    [...children.values()].flatMap((ids) => [...ids.keys()]),
  );

  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const expanded = new Set<string>();

  const visit = (node: GraphNode, incoming?: GraphLink): Branch => {
    expanded.add(node.id);

    return {
      node,
      incoming,
      onPath: incoming !== undefined && pathLinks.has(incoming),
      dependency: incoming !== undefined && incoming.kind !== "supportedOn",
      children: [...(children.get(node.id) ?? [])]
        .sort(
          ([a, onA], [b, onB]) =>
            Number(pathLinks.has(onB)) - Number(pathLinks.has(onA)) ||
            a.localeCompare(b),
        )
        .flatMap(([id, highlighted]) => {
          const child = nodes.get(id);

          return child && !expanded.has(id) ? [visit(child, highlighted)] : [];
        }),
    };
  };

  const ordered = [...graph.nodes].sort((a, b) => a.id.localeCompare(b.id));

  const roots = ordered
    .filter(({ id }) => !hasParent.has(id))
    .flatMap((node) => (expanded.has(node.id) ? [] : [visit(node)]));

  for (const node of ordered) {
    if (!expanded.has(node.id)) roots.push(visit(node));
  }

  return roots;
};

export type SelectionRoute = {
  branch: Branch;
  next: SelectionRoute | undefined;
  forks: Array<SelectionRoute>;
};

type RankedRoute = SelectionRoute & {
  distanceToSelection: number;
  size: number;
};

const rankRoute = (
  branch: Branch,
  selected: ReadonlySet<string>,
): RankedRoute => {
  const children = branch.children.map((child) => rankRoute(child, selected));

  // Continue toward a selected endpoint before following an automatic requirement.
  children.sort(
    (a, b) =>
      b.distanceToSelection - a.distanceToSelection ||
      b.size - a.size ||
      a.branch.node.id.localeCompare(b.branch.node.id),
  );

  const [next, ...forks] = children;

  return {
    branch,
    next,
    forks: forks.sort((a, b) => a.size - b.size),
    distanceToSelection: Math.max(
      selected.has(branch.node.id) ? 0 : -1,
      ...children.flatMap((child) =>
        child.distanceToSelection < 0 ? [] : [child.distanceToSelection + 1],
      ),
    ),
    size: 1 + children.reduce((total, child) => total + child.size, 0),
  };
};

export const projectSelection = (
  graph: GraphData,
  selected: ReadonlySet<string>,
  pathLinks: ReadonlySet<GraphLink>,
) => {
  const required = withRequirements(graph.links, selected);
  const included = new Set(required);

  for (const { source, target } of pathLinks) {
    included.add(source);
    included.add(target);
  }

  const routes: Array<SelectionRoute> = projectTree(
    isolate(graph, included),
    pathLinks,
    selected,
  ).map((branch) => rankRoute(branch, selected));

  return { routes, required };
};
