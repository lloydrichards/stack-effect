import {
  forceCollide,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
} from "d3-force";
import { Order } from "effect";
import type { GraphData, GraphLink } from "./data";
import { forceDefaults, settle, type ForceSettings } from "./debug-forces";
import { bendToward, interpolate } from "./dependency-path";
import {
  type catalogPositions,
  center,
  nodeFootprint,
  supportedTargets,
} from "./layout";

type Positioned = ReturnType<typeof catalogPositions>[number];

type Point = Pick<Positioned, "x" | "y">;

type Chain = {
  source: GraphLink;
  span: GraphLink;
  target: GraphLink;
};

const primaryChains = (graph: GraphData): Array<Chain> => {
  const supports = supportedTargets(graph.links);

  const attachments = new Map(
    graph.links
      .filter(
        (link) =>
          link.kind === "supportedOn" && supports.get(link.source)?.size === 1,
      )
      .map((link) => [link.source, link]),
  );

  const candidates = graph.links.flatMap((span): Array<Chain> => {
    if (!["implies", "requiredModule"].includes(span.kind)) return [];
    const source = attachments.get(span.source);
    const target = attachments.get(span.target);

    return source && target && source.target !== target.target
      ? [{ source, span, target }]
      : [];
  });

  // Insertion order breaks ties. An implication takes priority over other requirements.
  candidates.sort(
    (a, b) =>
      Number(b.span.kind === "implies") - Number(a.span.kind === "implies"),
  );

  const byModule = new Map(
    candidates.toReversed().map((chain) => [chain.span.source, chain]),
  );

  return [...byModule.values()];
};

const mean = (points: Array<Point>) => {
  const sum = points.reduce(
    (total, { x, y }) => ({ x: total.x + x, y: total.y + y }),
    { x: 0, y: 0 },
  );

  return { x: sum.x / points.length, y: sum.y / points.length };
};

const centralPull = 0.25;
const hubRepulsion = 0.5;

const chainLanes = (chains: Array<Chain>) => {
  const groups = new Map<string, Array<Chain>>();

  for (const chain of chains) {
    const key = JSON.stringify(
      [chain.source.target, chain.target.target].sort(Order.String),
    );

    const group = groups.get(key) ?? [];
    group.push(chain);
    groups.set(key, group);
  }

  return new Map(
    [...groups.values()].flatMap((group) =>
      group
        .sort((a, b) => a.span.source.localeCompare(b.span.source))
        .map(
          (chain, index) =>
            [
              chain,
              (index - (group.length - 1) / 2) *
                Math.min(14, 112 / group.length),
            ] as const,
        ),
    ),
  );
};

const offsetLane = (
  point: Point,
  start: Positioned,
  end: Positioned,
  offset: number,
): Point => {
  const orientation = start.id.localeCompare(end.id) < 0 ? 1 : -1;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const scale = (orientation * offset) / Math.max(1, Math.hypot(dx, dy));

  return { x: point.x - dy * scale, y: point.y + dx * scale };
};

type Proposal = { point: Point; opposite: string };

const chainAnchors = (
  chains: Array<Chain>,
  positions: ReadonlyMap<string, Positioned>,
) => {
  const proposals = new Map<string, Array<Proposal>>();
  const lanes = chainLanes(chains);

  for (const chain of chains) {
    const { source, target } = chain;
    const start = positions.get(target.target);
    const end = positions.get(source.target);

    if (!start || !end) continue;

    for (const [id, t, opposite] of [
      [target.source, 0.29, end.id],
      [source.source, 0.69, start.id],
    ] as const) {
      const points = proposals.get(id) ?? [];
      const onChord = interpolate(start, end, t);

      // Ease the inward deflection to zero at both fixed endpoints.
      const bend = bendToward(
        start,
        end,
        onChord,
        center,
        2.24 * centralPull * t * (1 - t),
      );

      const lane = (lanes.get(chain) ?? 0) * Math.sin(Math.PI * t);
      points.push({ point: offsetLane(bend, start, end, lane), opposite });
      proposals.set(id, points);
    }
  }

  return proposals;
};

const secondaryPulls = (
  links: Array<GraphLink>,
  primary: ReadonlySet<GraphLink>,
  anchors: ReadonlyMap<string, Point>,
) => {
  const neighbors = new Map<string, Map<string, Point>>();

  for (const link of links) {
    if (link.kind === "supportedOn" || primary.has(link)) continue;

    for (const [id, neighbor] of [
      [link.source, link.target],
      [link.target, link.source],
    ] as const) {
      const point = anchors.get(neighbor);

      if (!point) continue;
      const adjacent = neighbors.get(id) ?? new Map<string, Point>();
      adjacent.set(neighbor, point);
      neighbors.set(id, adjacent);
    }
  }

  return neighbors;
};

const pullToward = (point: Point, neighbor: Point): Point => {
  const distance = Math.hypot(neighbor.x - point.x, neighbor.y - point.y);
  const weight = Math.min(0.12, 14 / Math.max(1, distance));

  return interpolate(point, neighbor, weight);
};

const targetReach = (
  graph: GraphData,
  supports: ReturnType<typeof supportedTargets>,
) => {
  const reach = new Map(
    [...supports].map(([id, targets]) => [id, new Set(targets)]),
  );

  for (const { kind, source, target } of graph.links) {
    if (kind === "supportedOn") continue;

    for (const [id, neighbor] of [
      [source, target],
      [target, source],
    ] as const) {
      const targets = reach.get(id) ?? new Set<string>();

      for (const related of supports.get(neighbor) ?? []) targets.add(related);
      reach.set(id, targets);
    }
  }

  return reach;
};

const chainAnchor = (proposals: Array<Proposal>) => {
  const byTarget = new Map<string, Array<Point>>();

  for (const { opposite, point } of proposals) {
    const group = byTarget.get(opposite) ?? [];
    group.push(point);
    byTarget.set(opposite, group);
  }

  return mean([...byTarget.values()].map(mean));
};

const targetDegrees = (supports: ReturnType<typeof supportedTargets>) => {
  const degrees = new Map<string, number>();

  for (const targets of supports.values()) {
    for (const target of targets)
      degrees.set(target, (degrees.get(target) ?? 0) + 1);
  }

  return degrees;
};

const collisionRadius = (
  node: Positioned,
  context: {
    degrees: ReadonlyMap<string, number>;
    proposals: ReadonlyMap<string, Array<Proposal>>;
    bundles: ReadonlyMap<string, unknown>;
  },
) => {
  const { degrees, proposals, bundles } = context;
  const footprint = nodeFootprint(node, bundles.has(node.id));

  if (node.kind === "target")
    return footprint + 9 + 6 * Math.sqrt(degrees.get(node.id) ?? 0);
  const count = proposals.get(node.id)?.length ?? 0;
  const padding = count > 1 ? 6 + Math.min(4, count - 1) : 3;

  return footprint + padding;
};

const favorReach = (
  anchor: Point,
  targets: ReadonlySet<string> | undefined,
  positions: ReadonlyMap<string, Positioned>,
) => {
  const points = [...(targets ?? [])].flatMap((id) => {
    const target = positions.get(id);

    return target ? [target] : [];
  });

  if (points.length < 2) return anchor;

  return interpolate(
    anchor,
    mean(points),
    Math.min(0.42, 0.14 * (points.length - 1)),
  );
};

const insideCanvas = (
  anchor: Point,
  reach: ReadonlySet<string> | undefined,
) => {
  const count = reach?.size ?? 0;

  if (count < 2) return anchor;

  return interpolate(anchor, center, Math.min(0.52, 0.35 + (count - 2) * 0.06));
};

const hubSpacing = (
  links: Array<GraphLink>,
  positions: ReadonlyMap<string, Positioned>,
  settings: ForceSettings,
) => {
  const adjacent = new Map<string, Set<string>>();

  for (const { source, target } of links) {
    if (
      positions.get(source)?.kind !== "module" ||
      positions.get(target)?.kind !== "module"
    )
      continue;

    for (const [id, neighbor] of [
      [source, target],
      [target, source],
    ] as const) {
      const ids = adjacent.get(id) ?? new Set<string>();
      ids.add(neighbor);
      adjacent.set(id, ids);
    }
  }

  return forceManyBody<Positioned>()
    .distanceMax(settings.hubRange)
    .strength(
      ({ id }) =>
        -35 *
        Math.min(5, adjacent.get(id)?.size ?? 0) *
        hubRepulsion *
        settings.hubRepulsion,
    );
};

export const catalogChainLayout = (
  graph: GraphData,
  baseline: Array<Positioned>,
  bundles: ReadonlyMap<string, unknown>,
  debug?: { settings: ForceSettings; vectors: boolean },
) => {
  const settings = debug?.settings ?? forceDefaults;
  const positions = new Map(baseline.map((node) => [node.id, node]));
  const chains = primaryChains(graph);

  const primary = new Set(
    chains.flatMap(({ source, span, target }) => [source, span, target]),
  );

  const proposals = chainAnchors(chains, positions);
  const supports = supportedTargets(graph.links);
  const reach = targetReach(graph, supports);
  const degrees = targetDegrees(supports);

  const anchors = new Map(
    baseline.map((node) => {
      const points = proposals.get(node.id);

      const supported =
        (supports.get(node.id)?.size ?? 0) > 1
          ? interpolate(node.anchor, center, 0.32 * centralPull)
          : node.anchor;

      const anchor = points ? chainAnchor(points) : supported;
      const targets = reach.get(node.id);
      const adjusted = favorReach(anchor, targets, positions);

      return [node.id, insideCanvas(adjusted, targets)] as const;
    }),
  );

  const pulls = secondaryPulls(graph.links, primary, anchors);

  const nodes = baseline.map((node) => {
    if (node.kind === "target") return { ...node };
    const start = anchors.get(node.id) ?? node.anchor;
    const neighbors = pulls.get(node.id);

    const anchor = neighbors
      ? pullToward(start, mean([...neighbors.values()]))
      : start;

    return { ...node, ...anchor, anchor, vx: 0, vy: 0 };
  });

  const simulation = forceSimulation(nodes)
    .stop()
    .force(
      "x",
      forceX<Positioned>(({ anchor }) => anchor.x).strength(
        settings.layoutAnchor,
      ),
    )
    .force(
      "y",
      forceY<Positioned>(({ anchor }) => anchor.y).strength(
        settings.layoutAnchor,
      ),
    )
    .force(
      "collide",
      forceCollide<Positioned>((node) =>
        collisionRadius(node, { degrees, proposals, bundles }),
      )
        .strength(settings.layoutCollision)
        .iterations(3),
    )
    .force("hub spacing", hubSpacing(graph.links, positions, settings));

  const vectors = settle(
    simulation,
    settings.layoutTicks,
    debug?.vectors ?? false,
    settings,
  );

  return {
    nodes,
    chains,
    primary,
    vectors,
  };
};
