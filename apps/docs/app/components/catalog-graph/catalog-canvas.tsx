import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { Button } from "~/components/atoms/button";
import { SelectionCanvasPanel } from "~/components/organisms/selection-canvas-panel";
import type { CatalogLayout } from "~/workers/catalog-layout.worker";
import { edgeKey, useCanvasMotion } from "./canvas-motion";
import { CanvasNodePreview } from "./canvas-node-preview";
import { CatalogBands } from "./catalog-bands";
import { catalogColor } from "./catalog-colors";
import type { GraphData, GraphLink } from "./data";
import type { DebugOptions } from "./debug-forces";
import { GraphDebugOverlays, PICK_RADIUS } from "./graph-debug";
import {
  center,
  nodeFootprint,
  targetHalfSide,
  templateRadius,
} from "./layout";
import {
  indexSelectionEdges,
  selectionPaths,
  withRequirements,
} from "./selection-projection";

type Positioned = CatalogLayout["chains"]["nodes"][number];

const VIEW_WIDTH = 720;
const VIEW_HEIGHT = 620;

const emptyLayout: CatalogLayout = {
  graph: { nodes: [], links: [] },
  domain: undefined,
  bundles: new Map(),
  representative: new Map(),
  chains: { nodes: [], chains: [], primary: new Set(), vectors: undefined },
};

// A nearest-site query gives Voronoi picking without drawing the cells.
const nearestCanvasNode = (
  {
    currentTarget,
    clientX,
    clientY,
  }: Pick<MouseEvent<SVGSVGElement>, "currentTarget" | "clientX" | "clientY">,
  nodes: ReadonlyArray<Positioned>,
) => {
  const transform = currentTarget.getScreenCTM();

  if (!transform) return undefined;

  const point = new DOMPoint(clientX, clientY).matrixTransform(
    transform.inverse(),
  );

  let closest: Positioned | undefined;
  // Limit the cells so empty canvas can still clear the selection.
  let distanceSquared = PICK_RADIUS ** 2;

  for (const node of nodes) {
    const candidate = (node.x - point.x) ** 2 + (node.y - point.y) ** 2;

    if (candidate >= distanceSquared) continue;
    closest = node;
    distanceSquared = candidate;
  }

  return closest?.id;
};

const touches = ({ source, target }: GraphLink, id: string | undefined) =>
  source === id || target === id;

const isCatalogLink = (
  link: GraphLink,
  members: ReadonlySet<string> | undefined,
) =>
  Boolean(
    members?.has(link.source) &&
    (link.kind === "supportedOn" || members.has(link.target)),
  );

const edgePath = (
  from: Positioned,
  to: Positioned,
  straight: boolean,
  clearance: number,
) => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;

  const control = straight
    ? from
    : {
        x: (from.x + to.x) / 2 - dy * 0.16,
        y: (from.y + to.y) / 2 + dx * 0.16,
      };

  const distance = Math.hypot(to.x - control.x, to.y - control.y);
  const trim = Math.min(clearance / (distance || 1), 0.9);
  const end = `${to.x + (control.x - to.x) * trim} ${to.y + (control.y - to.y) * trim}`;
  const start = `M ${from.x} ${from.y}`;

  return straight
    ? `${start} L ${end}`
    : `${start} Q ${control.x} ${control.y} ${end}`;
};

type EdgeAppearance = {
  emphatic: boolean;
  chain: boolean;
  priority: number;
  drawn: boolean;
  arrow: boolean;
  hovered: boolean;
  catalog: boolean;
  muted: boolean;
  path: boolean;
};

const CanvasEdges = ({
  links,
  positions,
  opacity,
  activeLinks,
  hovered,
  primary,
  requirements,
  catalogFocus,
  pathLinks,
  hasSelection,
  bundles,
}: {
  links: Array<GraphLink>;
  positions: ReadonlyMap<string, Positioned>;
  opacity: ReadonlyMap<GraphLink, number>;
  activeLinks: ReadonlySet<GraphLink>;
  bundles: CatalogLayout["bundles"];
  hovered: string | undefined;
  primary: ReadonlySet<GraphLink>;
  requirements: ReadonlySet<string>;
  catalogFocus: ReadonlySet<string> | undefined;
  pathLinks: ReadonlySet<GraphLink>;
  hasSelection: boolean;
}) => {
  const markers = useId();

  const emphasizedLink = (link: GraphLink) =>
    (link.kind === "requiredModule" && requirements.has(link.source)) ||
    isCatalogLink(link, catalogFocus);

  const ambientRelationship = (link: GraphLink) =>
    ["requiredModule", "childOf"].includes(link.kind) && !primary.has(link);

  const isMuted = (link: GraphLink) =>
    (hasSelection || catalogFocus !== undefined) &&
    !pathLinks.has(link) &&
    !emphasizedLink(link);

  const edgePriority = (link: GraphLink) =>
    pathLinks.has(link)
      ? 3
      : emphasizedLink(link)
        ? 2
        : Number(touches(link, hovered));

  const previous = useRef(new Map<string, EdgeAppearance>());

  const appearances = new Map(
    links.map((link) => {
      const key = edgeKey(link);
      const emphatic = emphasizedLink(link);
      const chain = primary.has(link);
      const priority = edgePriority(link);

      const appearance = {
        emphatic,
        chain,
        priority,
        drawn:
          link.kind === "supportedOn" ||
          priority > 0 ||
          chain ||
          ambientRelationship(link),
        arrow: link.kind !== "supportedOn" && emphatic && !catalogFocus,
        hovered: touches(link, hovered),
        catalog: isCatalogLink(link, catalogFocus),
        muted: isMuted(link),
        path: pathLinks.has(link),
      };

      return [
        key,
        activeLinks.has(link)
          ? appearance
          : (previous.current.get(key) ?? appearance),
      ] as const;
    }),
  );

  useLayoutEffect(() => {
    previous.current = appearances;
  });

  const ordered = links
    .filter((link) => appearances.get(edgeKey(link))?.drawn)
    .sort(
      (a, b) =>
        (appearances.get(edgeKey(a))?.priority ?? 0) -
        (appearances.get(edgeKey(b))?.priority ?? 0),
    );

  return (
    <>
      <defs>
        <marker
          id={markers}
          viewBox="0 0 8 8"
          refX="8"
          refY="4"
          markerWidth="7"
          markerHeight="7"
          markerUnits="userSpaceOnUse"
          orient="auto"
        >
          <path d="M 0 0 L 8 4 L 0 8 Z" fill="context-stroke" />
        </marker>
      </defs>
      {ordered.map((link) => {
        const source = positions.get(link.source);
        const target = positions.get(link.target);

        if (!source || !target) return null;
        const appearance = appearances.get(edgeKey(link));

        if (!appearance) return null;
        const { arrow } = appearance;

        const clearance = arrow
          ? nodeFootprint(target, bundles.has(target.id)) + 2
          : 0;

        return (
          <g key={edgeKey(link)} opacity={opacity.get(link)}>
            <path
              className="canvas-edge"
              d={edgePath(source, target, appearance.chain, clearance)}
              data-dependency={link.kind !== "supportedOn"}
              data-chain={appearance.chain}
              data-emphasized={appearance.emphatic}
              data-hovered={appearance.hovered}
              data-catalog-link={appearance.catalog}
              data-muted={appearance.muted}
              data-path={appearance.path}
              data-source={link.source}
              data-target={link.target}
              data-kind={link.kind}
              markerEnd={arrow ? `url(#${markers})` : undefined}
            />
          </g>
        );
      })}
    </>
  );
};

const BundleMark = ({ scale }: { scale: number }) => (
  <g className="canvas-bundle-mark" transform={`rotate(45) scale(${scale})`}>
    <rect x="-6" y="-7" width="10" height="10" rx="2" />
    <rect x="-3" y="-4" width="10" height="10" rx="2" />
  </g>
);

const CanvasGlyph = ({
  node,
  bundled,
}: {
  node: Positioned;
  bundled: boolean;
}) => {
  if (node.kind === "target") {
    const halfSide = targetHalfSide(node);

    return (
      <rect
        x={-halfSide}
        y={-halfSide}
        width={2 * halfSide}
        height={2 * halfSide}
        rx={halfSide * 0.4}
      />
    );
  }

  if (bundled) return <BundleMark scale={nodeFootprint(node, true) / 10} />;

  return <circle r={nodeFootprint(node, false)} />;
};

const CanvasNode = ({
  node,
  opacity,
  exiting,
  picked,
  hovered,
  hoverNeighbor,
  visible,
  bundled,
  color,
  outlined,
  inspect,
  revealOnFocus,
  pick,
}: {
  node: Positioned;
  opacity: number;
  exiting: boolean;
  picked: boolean;
  hovered: boolean;
  hoverNeighbor: boolean;
  visible: boolean;
  bundled: boolean;
  color: string | undefined;
  outlined: boolean;
  inspect: (id: string | undefined) => void;
  revealOnFocus: (element: SVGGElement) => void;
  pick: (id: string) => void;
}) => {
  const target = node.kind === "target";

  return (
    <g
      className="canvas-node"
      data-kind={node.kind}
      data-catalog={node.source}
      data-node-id={node.id}
      data-internal={node.internal}
      data-hovered={hovered}
      data-hover-neighbor={hoverNeighbor}
      data-muted={!visible}
      transform={`translate(${node.x}, ${node.y})`}
      opacity={opacity}
      role={exiting ? undefined : "button"}
      aria-hidden={exiting || undefined}
      pointerEvents={exiting ? "none" : undefined}
      aria-label={bundled ? `${node.title}, module bundle` : node.title}
      aria-pressed={picked}
      tabIndex={exiting ? undefined : 0}
      onFocus={({ currentTarget }) => {
        inspect(node.id);

        if (currentTarget.matches(":focus-visible"))
          revealOnFocus(currentTarget);
      }}
      onBlur={() => inspect(undefined)}
      onClick={exiting ? undefined : () => pick(node.id)}
      onKeyDown={(event) => {
        if (!exiting && ["Enter", " "].includes(event.key)) {
          event.preventDefault();
          pick(node.id);
        }
      }}
    >
      {!visible && (
        <g className="canvas-glyph-backing" aria-hidden="true">
          <CanvasGlyph node={node} bundled={bundled} />
        </g>
      )}
      <g
        className={
          color
            ? "canvas-glyph canvas-catalog-color text-(--catalog-color)"
            : "canvas-glyph"
        }
        data-outlined={(outlined || picked) && !hovered}
        style={{ "--catalog-color": color }}
      >
        <CanvasGlyph node={node} bundled={bundled} />
      </g>
      {target && (
        <text y={-targetHalfSide(node) - 10} textAnchor="middle">
          {node.title}
        </text>
      )}
    </g>
  );
};

const neighborhood = (links: Array<GraphLink>, focus: string | undefined) =>
  new Set([
    focus,
    ...links
      .filter((link) => touches(link, focus))
      .flatMap(({ source, target }) => [source, target]),
  ]);

const CanvasLegend = () => (
  <div
    className="absolute bottom-4.5 left-4.5 flex flex-wrap items-center gap-2.5 px-3 py-2 text-xs text-foreground *:inline-flex *:items-center *:gap-1.25 *:whitespace-nowrap @max-[50rem]:bottom-2.25 @max-[50rem]:left-2.25 @max-[50rem]:max-w-[calc(100%-10rem)] @max-[50rem]:gap-1.25 @max-[50rem]:p-2 @max-[50rem]:*:whitespace-normal"
    role="group"
    aria-label="Graph legend"
  >
    <span>
      <i
        data-mark="target"
        className="inline-block shrink-0 size-2.5 rounded-xs bg-foreground"
      />{" "}
      Target
    </span>
    <span>
      <i
        data-mark="module"
        className="inline-block shrink-0 size-2 rounded-full bg-primary"
      />{" "}
      Module
    </span>
    <span>
      <i
        data-mark="internal"
        className="inline-block shrink-0 size-1.25 rounded-full bg-canvas-internal"
      />{" "}
      Internal
    </span>
    <span>
      <i
        data-mark="bundle"
        className="inline-block shrink-0 canvas-legend-bundle size-2 rotate-45 rounded-xs bg-primary"
      />{" "}
      Bundle
    </span>
    <span>
      <i
        data-mark="support"
        className="inline-block shrink-0 h-0 w-4 border-t border-canvas-line"
      />{" "}
      is supported
    </span>
    <span>
      <i
        data-mark="relationship"
        className="inline-block shrink-0 h-0 w-4 border-t border-dashed border-primary"
      />{" "}
      Relationship
    </span>
  </div>
);

const catalogNeighborhood = (graph: GraphData, catalog: string | undefined) => {
  if (!catalog) return undefined;

  const members = new Set(
    graph.nodes.filter((node) => node.source === catalog).map(({ id }) => id),
  );

  const visible = new Set(members);

  for (const { source, target, kind } of graph.links) {
    if (kind === "supportedOn" && members.has(source)) visible.add(target);
  }

  return { members, visible };
};

const revealOffset = (start: number, end: number, min: number, max: number) =>
  start < min ? start - min : Math.max(0, end - max);

const useCanvasPan = (
  nodes: ReadonlyArray<Positioned>,
  setCanvasHover: (id: string | undefined) => void,
) => {
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [panning, setPanning] = useState(false);

  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    scale: number;
    origin: typeof pan;
    moved: boolean;
  } | null>(null);

  const suppressClick = useRef(false);

  const pointer = useRef<Parameters<typeof nearestCanvasNode>[0] | undefined>(
    undefined,
  );

  useLayoutEffect(() => {
    if (pointer.current && !drag.current)
      setCanvasHover(nearestCanvasNode(pointer.current, nodes));
  }, [nodes, setCanvasHover]);

  const startPan = (event: PointerEvent<SVGSVGElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    const scale = event.currentTarget.getScreenCTM()?.a;

    if (!scale) return;
    suppressClick.current = false;
    pointer.current = undefined;
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      scale,
      origin: pan,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const movePointer = (event: PointerEvent<SVGSVGElement>) => {
    const start = drag.current;

    if (!start) {
      if (event.pointerType !== "touch") {
        const { currentTarget, clientX, clientY } = event;
        pointer.current = { currentTarget, clientX, clientY };
        setCanvasHover(nearestCanvasNode(event, nodes));
      }

      return;
    }

    if (start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;

    if (!start.moved && Math.hypot(dx, dy) < 5) return;
    start.moved = true;
    suppressClick.current = true;
    setPanning(true);
    setCanvasHover(undefined);
    setPan({
      x: start.origin.x - dx / start.scale,
      y: start.origin.y - dy / start.scale,
    });
  };

  const endPan = (event: PointerEvent<SVGSVGElement>) => {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    setPanning(false);
  };

  const revealOnFocus = (element: SVGGElement) => {
    const svg = element.ownerSVGElement;
    const scale = svg?.getScreenCTM()?.a;

    if (!svg || !scale) return;
    const viewport = svg.getBoundingClientRect();
    const node = element.getBoundingClientRect();
    const margin = 12;

    const x = revealOffset(
      node.left,
      node.right,
      viewport.left + margin,
      viewport.right - margin,
    );

    const y = revealOffset(
      node.top,
      node.bottom,
      viewport.top + margin,
      viewport.bottom - margin,
    );

    if (x !== 0 || y !== 0) {
      setPan((current) => ({
        x: current.x + x / scale,
        y: current.y + y / scale,
      }));
    }
  };

  return {
    pan,
    setPan,
    panning,
    suppressClick,
    startPan,
    movePointer,
    endPan,
    leave: () => {
      pointer.current = undefined;
      setCanvasHover(undefined);
    },
    revealOnFocus,
  };
};

const useCanvasSelection = (
  { graph: { links }, representative }: CatalogLayout,
  visibleIds: ReadonlyMap<string, Positioned>,
  initialSelection: ReadonlySet<string> | undefined,
) => {
  const [selection, setSelection] = useState<ReadonlySet<string>>(
    () => initialSelection ?? new Set(),
  );

  const ids = useMemo(
    () =>
      new Set(
        [...selection].flatMap((id) => {
          const visibleId = representative.get(id) ?? id;

          return visibleIds.has(visibleId) ? [visibleId] : [];
        }),
      ),
    [selection, representative, visibleIds],
  );

  const adjacentEdges = useMemo(() => indexSelectionEdges(links), [links]);

  const pathLinks = useMemo(
    () => selectionPaths(adjacentEdges, ids),
    [adjacentEdges, ids],
  );

  const requirements = useMemo(
    () => withRequirements(links, ids),
    [links, ids],
  );

  const pathNodes = new Set([
    ...requirements,
    ...[...pathLinks].flatMap(({ source, target }) => [source, target]),
  ]);

  const removeSelection = (id: string) =>
    setSelection(
      (current) =>
        new Set(
          [...current].filter(
            (item) => (representative.get(item) ?? item) !== id,
          ),
        ),
    );

  const toggleSelection = (id: string) => {
    if (ids.has(id)) removeSelection(id);
    else setSelection((current) => new Set([...current, id]));
  };

  return {
    ids,
    requirements,
    pathLinks,
    pathNodes,
    removeSelection,
    toggleSelection,
    setSelection,
  };
};

const NodeSizeLegend = ({
  domain,
  scale,
}: {
  domain: NonNullable<CatalogLayout["domain"]>;
  scale: number;
}) => {
  const { min, max } = domain;
  const midpoint = Math.round((min + max) / 2);

  const values =
    min === max
      ? [min]
      : midpoint > min && midpoint < max
        ? [max, midpoint, min]
        : [max, min];

  const labels = values.map((lines) => lines.toLocaleString());
  const maxRadius = templateRadius(max, domain) * scale;
  const centerX = maxRadius + 1;
  const baseline = 2 * maxRadius + 6;
  const labelX = 2 * maxRadius + 17;
  const width = labelX + max.toLocaleString().length * 6 + 3;
  let labelY = -7;

  const marks = values.map((lines) => {
    const radius = templateRadius(lines, domain) * scale;
    const top = baseline - 2 * radius;
    labelY = Math.max(top, labelY + 13);

    return { lines, radius, top, labelY };
  });

  const height = Math.max(baseline + 1, labelY + 7);

  return (
    <div className="px-2 py-1 text-xs text-foreground">
      <span>Lines of Code</span>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={`Lines of Code size references: ${labels.join(", ")}`}
      >
        {marks.map(({ lines, radius, top, labelY }) => (
          <g key={lines}>
            <circle
              cx={centerX}
              cy={baseline - radius}
              r={radius}
              fill="none"
              stroke="currentColor"
            />
            <path
              d={`M ${centerX} ${top} H ${2 * centerX} L ${labelX - 4} ${labelY}`}
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.45"
              strokeDasharray="2 3"
            />
            <text
              x={labelX}
              y={labelY}
              dominantBaseline="middle"
              fill="currentColor"
              fontSize="10"
              className="tabular-nums"
            >
              {lines.toLocaleString()}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
};

const CanvasZoom = ({
  zoom,
  setZoom,
  resetPan,
}: {
  zoom: number;
  setZoom: (zoom: number) => void;
  resetPan: () => void;
}) => (
  <div
    className="flex items-center gap-1 rounded-md border bg-card p-1 text-card-foreground shadow-sm"
    role="group"
    aria-label="Canvas zoom"
  >
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-label="Zoom out"
      disabled={zoom <= 0.75}
      onClick={() => setZoom(Math.max(0.75, zoom - 0.25))}
    >
      −
    </Button>
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="tabular-nums"
      aria-label="Reset canvas view"
      title="Reset canvas view"
      onClick={() => {
        setZoom(1);
        resetPan();
      }}
    >
      {Math.round(zoom * 100)}%
    </Button>
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-label="Zoom in"
      disabled={zoom >= 2}
      onClick={() => setZoom(Math.min(2, zoom + 0.25))}
    >
      +
    </Button>
  </div>
);

const visibleInCanvas = (
  id: string,
  pathNodes: ReadonlySet<string>,
  catalogNodes: ReadonlySet<string> | undefined,
  hasSelection: boolean,
) => pathNodes.has(id) || (catalogNodes?.has(id) ?? !hasSelection);

export const CatalogCanvas = ({
  layout = emptyLayout,
  debug,
  sources,
  highlightedCatalog,
  clearCatalog,
  catalogPanel,
  catalogTrigger,
  initialSelection,
}: {
  layout: CatalogLayout | undefined;
  debug?: DebugOptions | undefined;
  sources: ReadonlyArray<string>;
  highlightedCatalog: string | undefined;
  clearCatalog: () => void;
  catalogPanel: ReactNode;
  catalogTrigger: RefObject<HTMLButtonElement | null>;
  initialSelection: ReadonlySet<string> | undefined;
}) => {
  const { graph, bundles, chains } = layout;
  const { nodes } = chains;

  const positions = useMemo(
    () => new Map(nodes.map((node) => [node.id, node])),
    [nodes],
  );

  const indexBySource = new Map(sources.map((name, index) => [name, index]));
  const catalogFocus = catalogNeighborhood(graph, highlightedCatalog);

  const {
    ids,
    requirements,
    pathLinks,
    pathNodes,
    removeSelection,
    toggleSelection,
    setSelection,
  } = useCanvasSelection(layout, positions, initialSelection);

  const debugSettings = debug?.settings;
  const debugVectors = debug?.vectors;

  const motionDebug = useMemo(
    () =>
      debugSettings
        ? { settings: debugSettings, vectors: debugVectors ?? false }
        : undefined,
    [debugSettings, debugVectors],
  );

  const { frame, vectors } = useCanvasMotion(
    layout,
    pathLinks,
    ids,
    motionDebug,
  );

  const drawnPositions = new Map(
    [...frame.nodes].map(([id, { item }]) => [id, item]),
  );

  const interactiveNodes = useMemo(
    () =>
      [...frame.nodes.values()].flatMap(({ item }) =>
        positions.has(item.id) ? [item] : [],
      ),
    [frame.nodes, positions],
  );

  const edgeOpacity = new Map(
    [...frame.edges.values()].map(({ item, opacity }) => [item, opacity]),
  );

  const [canvasHover, setCanvasHover] = useState<string>();
  const [rowHover, setRowHover] = useState<string>();
  const [focusedNode, setFocusedNode] = useState<string>();

  const hovered = [rowHover, canvasHover, focusedNode].find(
    (id) => id !== undefined && positions.has(id),
  );

  const [zoom, setZoom] = useState(1);
  const [displayZoom, setDisplayZoom] = useState(1);
  const currentZoom = useRef(1);
  useLayoutEffect(() => {
    const from = currentZoom.current;

    if (from === zoom) return;

    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const started = performance.now();
    let request = 0;

    const draw = (value: number) => {
      currentZoom.current = value;
      setDisplayZoom(value);
    };

    const finish = () => {
      cancelAnimationFrame(request);
      draw(zoom);
    };

    const tick = (now: number) => {
      const progress = Math.min(1, (now - started) / 220);

      if (progress === 1) {
        finish();

        return;
      }

      draw(from + (zoom - from) * (1 - (1 - progress) ** 3));
      request = requestAnimationFrame(tick);
    };

    const onPreferenceChange = () => {
      if (preference.matches) finish();
    };

    if (preference.matches) finish();
    else request = requestAnimationFrame(tick);
    preference.addEventListener("change", onPreferenceChange);

    return () => {
      cancelAnimationFrame(request);
      preference.removeEventListener("change", onPreferenceChange);
    };
  }, [zoom]);

  const {
    pan,
    setPan,
    panning,
    suppressClick,
    startPan,
    movePointer,
    endPan,
    leave,
    revealOnFocus,
  } = useCanvasPan(interactiveNodes, setCanvasHover);

  const activeLinks = useMemo(() => new Set(graph.links), [graph.links]);
  const hasSelection = ids.size > 0;
  const hoverNeighbors = neighborhood(graph.links, hovered);
  hoverNeighbors.delete(hovered);

  const selectedPreview =
    ids.size === 1 ? ids.values().next().value : undefined;

  const preview = positions.get(hovered ?? selectedPreview ?? "");

  const ringTargets = [...frame.nodes.values()].flatMap(({ item, opacity }) =>
    item.kind === "target" ? [{ ...item, opacity }] : [],
  );

  const priorNodeStyles = useRef(
    new Map<
      string,
      {
        picked: boolean;
        visible: boolean;
        hovered: boolean;
        hoverNeighbor: boolean;
        outlined: boolean;
        color: string | undefined;
      }
    >(),
  );

  const nodeStyles = new Map(
    [...frame.nodes.values()].map(({ item: node }) => {
      const index = indexBySource.get(node.source ?? "");

      const style = {
        picked: ids.has(node.id),
        hovered: hovered === node.id,
        hoverNeighbor: hoverNeighbors.has(node.id),
        visible: visibleInCanvas(
          node.id,
          pathNodes,
          catalogFocus?.visible,
          hasSelection,
        ),
        color: index === undefined ? undefined : catalogColor(index),
        outlined: catalogFocus?.members.has(node.id) ?? false,
      };

      return [
        node.id,
        positions.has(node.id)
          ? style
          : (priorNodeStyles.current.get(node.id) ?? style),
      ] as const;
    }),
  );

  useLayoutEffect(() => {
    priorNodeStyles.current = nodeStyles;
  });

  const width = VIEW_WIDTH / displayZoom;
  const height = VIEW_HEIGHT / displayZoom;
  const graphRef = useRef<SVGSVGElement>(null);
  const [graphScale, setGraphScale] = useState(0);
  useLayoutEffect(() => {
    const svg = graphRef.current;

    if (!svg) return;

    const measure = () => {
      const { width, height } = svg.getBoundingClientRect();
      setGraphScale(Math.min(width / VIEW_WIDTH, height / VIEW_HEIGHT));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(svg);

    return () => observer.disconnect();
  }, []);

  const bounds = {
    x: center.x + pan.x - width / 2,
    y: center.y + pan.y - height / 2,
    width,
    height,
  };

  const pickNode = (id: string) => {
    clearCatalog();
    toggleSelection(id);
  };

  const remove = (id: string) => {
    if (rowHover === id) setRowHover(undefined);

    if (focusedNode === id) setFocusedNode(undefined);
    removeSelection(id);
  };

  const replaceSelection = (next: ReadonlySet<string>) => {
    clearCatalog();
    setCanvasHover(undefined);
    setRowHover(undefined);
    setFocusedNode(undefined);
    setSelection(next);
  };

  const clear = () => replaceSelection(new Set());

  const pickCanvasPoint = (event: MouseEvent<SVGSVGElement>) => {
    if (event.target !== event.currentTarget || suppressClick.current) return;
    const id = nearestCanvasNode(event, interactiveNodes);

    if (!id) {
      clear();

      return;
    }

    pickNode(id);
    setRowHover(undefined);

    if (
      event.nativeEvent instanceof window.PointerEvent &&
      event.nativeEvent.pointerType === "touch"
    )
      setCanvasHover(id);
  };

  return (
    <>
      <div className="canvas-inspectors">
        {catalogPanel}
        {(ids.size > 0 || initialSelection !== undefined) && (
          <SelectionCanvasPanel
            catalogTrigger={catalogTrigger}
            ids={ids}
            graph={graph}
            pathLinks={pathLinks}
            remove={remove}
            clear={clear}
            reset={
              initialSelection !== undefined
                ? () => replaceSelection(initialSelection)
                : undefined
            }
            hovered={hovered}
            inspect={(id) => {
              if (id) setCanvasHover(undefined);
              setRowHover(id);
            }}
            focusNode={setFocusedNode}
            reveal={canvasHover ?? focusedNode}
          />
        )}
      </div>
      {!debug && preview && (
        <CanvasNodePreview
          node={preview}
          pinned={preview.id === selectedPreview}
          bundled={bundles.get(preview.id)}
        />
      )}
      <div className="absolute right-4.5 bottom-4.5 flex flex-col items-end gap-2 @max-[50rem]:right-2.25 @max-[50rem]:bottom-2.25">
        {layout.domain && graphScale > 0 && (
          <NodeSizeLegend
            domain={layout.domain}
            scale={graphScale * displayZoom}
          />
        )}
        <CanvasZoom
          zoom={zoom}
          setZoom={setZoom}
          resetPan={() => setPan({ x: 0, y: 0 })}
        />
      </div>
      <svg
        ref={graphRef}
        className="canvas-dot-grid block size-full cursor-grab touch-none select-none data-[hovered=true]:cursor-pointer data-[panning=true]:cursor-grabbing"
        data-hovered={Boolean(canvasHover)}
        data-panning={panning}
        data-has-selection={hasSelection}
        aria-label="Catalog graph"
        role="group"
        style={{
          "--view-width": width,
          "--view-height": height,
          "--pan-x": pan.x,
          "--pan-y": pan.y,
        }}
        viewBox={`${bounds.x} ${bounds.y} ${width} ${height}`}
        onPointerDown={startPan}
        onPointerMove={movePointer}
        onPointerUp={endPan}
        onPointerCancel={endPan}
        onLostPointerCapture={endPan}
        onPointerLeave={leave}
        onClick={pickCanvasPoint}
        onKeyDown={(event) => {
          if (event.key === "Escape") clear();
        }}
      >
        <CatalogBands
          targets={ringTargets}
          sources={sources}
          highlighted={highlightedCatalog}
        />
        <CanvasEdges
          links={[...edgeOpacity.keys()]}
          positions={drawnPositions}
          opacity={edgeOpacity}
          activeLinks={activeLinks}
          bundles={frame.bundles}
          hovered={hovered}
          primary={frame.primary}
          requirements={requirements}
          catalogFocus={catalogFocus?.members}
          pathLinks={pathLinks}
          hasSelection={hasSelection}
        />
        {[...frame.nodes.values()].map(({ item: node, opacity }) => {
          const style = nodeStyles.get(node.id);

          if (!style) return null;

          return (
            <CanvasNode
              key={node.id}
              node={node}
              opacity={opacity}
              exiting={!positions.has(node.id)}
              {...style}
              bundled={frame.bundles.has(node.id)}
              inspect={setFocusedNode}
              revealOnFocus={revealOnFocus}
              pick={pickNode}
            />
          );
        })}
        {debug && (debug.cells || debug.vectors) && (
          <GraphDebugOverlays
            options={debug}
            sites={interactiveNodes}
            hovered={hovered}
            vectors={vectors}
            bounds={bounds}
          />
        )}
      </svg>
      <CanvasLegend />
    </>
  );
};
