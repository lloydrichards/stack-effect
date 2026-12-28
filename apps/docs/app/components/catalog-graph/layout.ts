import type { SimulationNodeDatum } from "d3-force";
import { Order } from "effect";
import type { GraphData, GraphNode } from "./data";

export const center = { x: 360, y: 310 };
export const ringRadius = 175;
const INTERNAL_RADIUS = 2.7;

type TemplateDomain = { min: number; max: number };

export const templateDomain = (
  nodes: GraphData["nodes"],
): TemplateDomain | undefined => {
  let domain: TemplateDomain | undefined;

  for (const { internal, templateLines } of nodes) {
    if (internal) continue;
    domain = domain
      ? {
          min: Math.min(domain.min, templateLines),
          max: Math.max(domain.max, templateLines),
        }
      : { min: templateLines, max: templateLines };
  }

  return domain;
};

export const templateRadius = (lines: number, { min, max }: TemplateDomain) => {
  const fraction = max === min ? 0.5 : (lines - min) / (max - min);

  return Math.sqrt(4 ** 2 + (12 ** 2 - 4 ** 2) * fraction);
};

export const targetHalfSide = (node: ForceNode) =>
  (node.radius * Math.sqrt(Math.PI)) / 2;

export const nodeFootprint = (node: ForceNode, bundled: boolean) => {
  if (node.kind === "target") return Math.SQRT2 * targetHalfSide(node);

  return bundled && node.internal ? 10 : node.radius;
};

type Point = { x: number; y: number };

type ForceNode = GraphNode &
  Point &
  SimulationNodeDatum & { anchor: Point; radius: number };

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

const catalogTargetOrder = (sources: ReadonlyArray<string>) => {
  const ranks = new Map(sources.map((name, index) => [name, index]));
  const rank = (node: GraphNode) => ranks.get(node.source ?? "") ?? ranks.size;

  return (a: GraphNode, b: GraphNode) =>
    rank(a) - rank(b) || a.id.localeCompare(b.id);
};

export const catalogPositions = (
  graph: GraphData,
  sources: ReadonlyArray<string>,
  domain: TemplateDomain | undefined,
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

  const targets = graph.nodes
    .filter(({ kind }) => kind === "target")
    .sort(catalogTargetOrder(sources));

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

  return graph.nodes.map((node): ForceNode => {
    const radius =
      node.internal || !domain
        ? INTERNAL_RADIUS
        : templateRadius(node.templateLines, domain);

    const fixed = anchors.get(node.id);

    if (fixed)
      return {
        ...node,
        radius,
        ...fixed,
        fx: fixed.x,
        fy: fixed.y,
        anchor: fixed,
      };

    const linked = new Set(
      [...(neighbors.get(node.id) ?? [])].flatMap((id) => [
        id,
        ...(byId.get(id)?.kind === "module"
          ? [...(neighbors.get(id) ?? [])]
          : []),
      ]),
    );

    const eligible = linked;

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
      .sort(Order.String)
      .join("|");

    const slot = moduleSlots.get(group) ?? 0;
    moduleSlots.set(group, slot + 1);
    const angle = slot * 2.399963;
    const spread = Math.sqrt(slot) * 13;
    const outward = points.length === 1 ? 55 / ringRadius : -0.17;

    const anchor = {
      x:
        average.x + (average.x - center.x) * outward + Math.cos(angle) * spread,
      y:
        average.y + (average.y - center.y) * outward + Math.sin(angle) * spread,
    };

    return { ...node, radius, ...anchor, anchor };
  });
};
