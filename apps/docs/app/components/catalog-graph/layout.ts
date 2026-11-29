import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from "d3-force";
import type { GraphData, GraphNode } from "./data";

export const center = { x: 360, y: 310 };
export const ringRadius = 175;

type Point = { x: number; y: number };
type ForceNode = GraphNode & Point & SimulationNodeDatum & { anchor: Point };

export const supportedTargets = (links: GraphData["links"]) => {
  const supports = new Map<string, Set<string>>();
  for (const { source, target, kind } of links) {
    if (kind !== "supportedOn") continue;
    const kinds = supports.get(source) ?? new Set<string>();
    kinds.add(target);
    supports.set(source, kinds);
  }

  return supports;
};

export const catalogTargetOrder = (sources: readonly string[]) => {
  const ranks = new Map(sources.map((name, index) => [name, index]));
  const rank = (node: GraphNode) => ranks.get(node.source ?? "") ?? ranks.size;
  return (a: GraphNode, b: GraphNode) =>
    rank(a) - rank(b) || a.id.localeCompare(b.id);
};

export const catalogPositions = (
  graph: GraphData,
  options: {
    order: "name" | "connections";
    engine: "force" | "anchors";
    charge: number;
    spring: number;
    outside: number;
    ticks: number;
    compactInternal?: boolean;
    catalogOrder?: readonly string[];
    model?: "stronger-support" | "direct-anchors" | "support-first";
  },
) => {
  const neighbors = new Map<string, Set<string>>();
  for (const { source, target } of graph.links) {
    for (const [id, neighbor] of [
      [source, target],
      [target, source],
    ] as const) {
      const adjacent = neighbors.get(id) ?? new Set<string>();
      adjacent.add(neighbor);
      neighbors.set(id, adjacent);
    }
  }

  const supports = supportedTargets(graph.links);

  const compare = options.catalogOrder
    ? catalogTargetOrder(options.catalogOrder)
    : (a: GraphNode, b: GraphNode) => a.title.localeCompare(b.title);
  const targets = graph.nodes
    .filter(({ kind }) => kind === "target")
    .sort(
      (a, b) =>
        (options.order === "connections"
          ? (neighbors.get(b.id)?.size ?? 0) - (neighbors.get(a.id)?.size ?? 0)
          : 0) || compare(a, b),
    );
  const anchors = new Map(
    targets.map(({ id }, index) => {
      const angle = (index * 2 * Math.PI) / targets.length - Math.PI / 2;
      return [
        id,
        {
          x: center.x + Math.cos(angle) * ringRadius,
          y: center.y + Math.sin(angle) * ringRadius,
        },
      ];
    }),
  );
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const moduleSlots = new Map<string, number>();
  const directAnchors =
    options.model === "direct-anchors" || options.model === "support-first";
  const nodes = graph.nodes.map((node): ForceNode => {
    const fixed = anchors.get(node.id);
    if (fixed)
      return { ...node, ...fixed, fx: fixed.x, fy: fixed.y, anchor: fixed };

    const linked = new Set(
      [...(neighbors.get(node.id) ?? [])].flatMap((id) => [
        id,
        ...(byId.get(id)?.kind === "module"
          ? [...(neighbors.get(id) ?? [])]
          : []),
      ]),
    );
    const direct = supports.get(node.id);
    const eligible = directAnchors && direct?.size ? direct : linked;
    const points = [...eligible].flatMap((id) => {
      const point = anchors.get(id);
      return point ? [point] : [];
    });
    const average =
      points.length === 0
        ? center
        : {
            x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
            y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
          };
    const group = points
      .map(({ x, y }) => `${x},${y}`)
      .sort()
      .join("|");
    const slot = moduleSlots.get(group) ?? 0;
    moduleSlots.set(group, slot + 1);
    const angle = slot * 2.399963;
    const spread = Math.sqrt(slot) * 13;
    const outward = points.length === 1 ? options.outside / ringRadius : -0.17;
    const anchor = {
      x:
        average.x + (average.x - center.x) * outward + Math.cos(angle) * spread,
      y:
        average.y + (average.y - center.y) * outward + Math.sin(angle) * spread,
    };
    return { ...node, ...anchor, anchor };
  });

  if (options.engine === "force") {
    const supportFirst = options.model === "support-first";
    const supportStrength =
      options.model === "stronger-support" || supportFirst ? 0.34 : 0.16;
    const sharesTarget = (a: ForceNode, b: ForceNode) =>
      [...(supports.get(a.id) ?? [])].some((id) => supports.get(b.id)?.has(id));
    const linkStrength = (
      link: SimulationLinkDatum<ForceNode> & GraphData["links"][number],
    ) => {
      if (link.kind === "supportedOn") return options.spring * supportStrength;
      if (!supportFirst) return options.spring * 0.09;
      const local =
        typeof link.source === "object" &&
        typeof link.target === "object" &&
        sharesTarget(link.source, link.target);
      if (!local) return options.spring * 0.045;
      return options.spring * (link.kind === "childOf" ? 0.15 : 0.09);
    };

    const links: Array<
      SimulationLinkDatum<ForceNode> & GraphData["links"][number]
    > = graph.links.map((link) => ({ ...link }));
    forceSimulation(nodes)
      .stop()
      .force(
        "links",
        forceLink<ForceNode, (typeof links)[number]>(links)
          .id(({ id }) => id)
          .distance(({ kind }) => (kind === "supportedOn" ? 64 : 85))
          .strength(linkStrength),
      )
      .force("charge", forceManyBody().strength(-options.charge))
      .force(
        "collision",
        forceCollide<ForceNode>((node) => {
          if (node.kind === "target") return 21;
          return options.compactInternal && node.internal ? 5 : 8;
        }),
      )
      .force(
        "anchorX",
        forceX<ForceNode>(({ anchor }) => anchor.x).strength(0.24),
      )
      .force(
        "anchorY",
        forceY<ForceNode>(({ anchor }) => anchor.y).strength(0.24),
      )
      .tick(options.ticks);
  }
  return nodes;
};
