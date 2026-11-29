import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { DisclosurePanel } from "~/components/molecules/disclosure-panel";
import { Button } from "~/components/ui/button";
import { CatalogBands } from "./catalog-bands";
import { catalogColor } from "./catalog-marks";
import { catalogChainLayout, chainsThrough } from "./chain-layout";
import type { GraphData, GraphLink, GraphNode } from "./data";
import { bundleInternalBranches } from "./internal-bundles";
import { catalogPositions, catalogTargetOrder, center } from "./layout";
import { SelectionBranches, selectionPaths } from "./selection-branches";

const layout = {
  order: "name",
  engine: "force",
  charge: 19,
  spring: 1,
  outside: 55,
  ticks: 220,
  compactInternal: true,
} as const;

type Positioned = ReturnType<typeof catalogPositions>[number];
// A nearest-site query gives Voronoi picking without drawing the cells.
const nearestCanvasNode = (
  { currentTarget, clientX, clientY }: MouseEvent<SVGSVGElement>,
  nodes: readonly Positioned[],
) => {
  const transform = currentTarget.getScreenCTM();
  if (!transform) return undefined;
  const point = new DOMPoint(clientX, clientY).matrixTransform(
    transform.inverse(),
  );
  let closest: Positioned | undefined;
  // Limit the cells so empty canvas can still clear the selection.
  let distanceSquared = 24 ** 2;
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
  from: { x: number; y: number },
  to: { x: number; y: number },
  straight: boolean,
) => {
  const start = `M ${from.x} ${from.y}`;
  const end = `${to.x} ${to.y}`;
  if (straight) return `${start} L ${end}`;
  const x = (from.x + to.x) / 2 - (to.y - from.y) * 0.16;
  const y = (from.y + to.y) / 2 + (to.x - from.x) * 0.16;
  return `${start} Q ${x} ${y} ${end}`;
};

const CanvasEdges = ({
  links,
  positions,
  hovered,
  focus,
  primary,
  focusedChains,
  adjacent,
  catalogFocus,
  pathLinks,
}: {
  links: GraphLink[];
  positions: ReadonlyMap<string, Positioned>;
  hovered: string | undefined;
  focus: string | undefined;
  primary: ReadonlySet<GraphLink>;
  focusedChains: ReadonlySet<GraphLink>;
  adjacent: ReadonlySet<string | undefined>;
  catalogFocus: ReadonlySet<string> | undefined;
  pathLinks: ReadonlySet<GraphLink>;
}) => {
  const markers = useId();
  const emphasizedLink = (link: GraphLink) =>
    touches(link, focus) ||
    focusedChains.has(link) ||
    isCatalogLink(link, catalogFocus);
  const ambientRelationship = (link: GraphLink) =>
    ["requiredModule", "childOf"].includes(link.kind) && !primary.has(link);
  const isMuted = (link: GraphLink) =>
    Boolean(focus ?? catalogFocus) &&
    !emphasizedLink(link) &&
    !(
      ambientRelationship(link) &&
      adjacent.has(link.source) &&
      adjacent.has(link.target)
    );
  const edgePriority = (link: GraphLink) =>
    pathLinks.has(link)
      ? 3
      : emphasizedLink(link)
        ? 2
        : Number(touches(link, hovered));
  const ordered = links
    .filter(
      (link) =>
        link.kind === "supportedOn" ||
        edgePriority(link) > 0 ||
        primary.has(link) ||
        ambientRelationship(link),
    )
    .sort((a, b) => edgePriority(a) - edgePriority(b));
  return (
    <>
      <defs>
        {(["target", "module"] as const).map((kind) => (
          <marker
            key={kind}
            id={`${markers}-${kind}`}
            viewBox="0 0 8 8"
            refX={kind === "target" ? 22 : 15}
            refY="4"
            markerWidth="7"
            markerHeight="7"
            markerUnits="userSpaceOnUse"
            orient="auto"
          >
            <path d="M 0 0 L 8 4 L 0 8 Z" fill="context-stroke" />
          </marker>
        ))}
      </defs>
      {ordered.map((link, index) => {
        const source = positions.get(link.source);
        const target = positions.get(link.target);
        if (!source || !target) return null;
        const emphasized = emphasizedLink(link);
        return (
          <path
            key={index}
            className="canvas-edge"
            d={edgePath(source, target, primary.has(link))}
            data-dependency={link.kind !== "supportedOn"}
            data-chain={primary.has(link)}
            data-emphasized={emphasized}
            data-hovered={touches(link, hovered)}
            data-catalog-link={isCatalogLink(link, catalogFocus)}
            data-muted={isMuted(link)}
            data-path={pathLinks.has(link)}
            data-source={link.source}
            data-target={link.target}
            data-kind={link.kind}
            markerEnd={
              link.kind !== "supportedOn" && emphasized && !catalogFocus
                ? `url(#${markers}-${target.kind})`
                : undefined
            }
          />
        );
      })}
    </>
  );
};

const BundleMark = () => (
  <g className="canvas-bundle-mark" transform="rotate(45)">
    <rect x="-6" y="-7" width="10" height="10" rx="2" />
    <rect x="-3" y="-4" width="10" height="10" rx="2" />
  </g>
);

const CanvasGlyph = ({
  node,
  bundled,
}: {
  node: GraphNode;
  bundled: boolean;
}) => {
  if (node.kind === "target") {
    return <rect x="-10" y="-10" width="20" height="20" rx="4" />;
  }
  if (bundled) return <BundleMark />;
  return <circle r={node.internal ? 2.7 : 4.8} />;
};

const CanvasNode = ({
  node,
  picked,
  hovered,
  hoverNeighbor,
  visible,
  shared,
  bundled,
  color,
  outlined,
  inspect,
  pick,
}: {
  node: Positioned;
  picked: boolean;
  hovered: boolean;
  hoverNeighbor: boolean;
  visible: boolean;
  shared: boolean;
  bundled: boolean;
  color: string | undefined;
  outlined: boolean;
  inspect: (id: string | undefined) => void;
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
      data-picked={picked}
      data-hovered={hovered}
      data-hover-neighbor={hoverNeighbor}
      data-shared={shared}
      data-bundle={bundled}
      data-muted={!visible}
      transform={`translate(${node.x}, ${node.y})`}
      role="button"
      aria-label={bundled ? `${node.title}, module bundle` : node.title}
      aria-pressed={picked}
      tabIndex={0}
      onFocus={() => inspect(node.id)}
      onBlur={() => inspect(undefined)}
      onClick={() => pick(node.id)}
      onKeyDown={(event) => {
        if (["Enter", " "].includes(event.key)) {
          event.preventDefault();
          pick(node.id);
        }
      }}
    >
      <g
        className={color ? "canvas-glyph canvas-catalog-color" : "canvas-glyph"}
        data-outlined={(outlined || picked) && !hovered}
        style={{ color }}
      >
        <CanvasGlyph node={node} bundled={bundled} />
      </g>
      {target && (
        <text y="-20" textAnchor="middle">
          {node.title}
        </text>
      )}
    </g>
  );
};

const BundleContents = ({ nodes }: { nodes: GraphNode[] }) => (
  <div className="canvas-bundle-members">
    <p className="font-mono text-xs text-muted-foreground">
      Internal modules in this bundle
    </p>
    <ul>
      {nodes.map((node) => (
        <li key={node.id}>{node.title}</li>
      ))}
    </ul>
  </div>
);

const HoverDetails = ({
  node,
  bundled,
}: {
  node: GraphNode;
  bundled: GraphNode[] | undefined;
}) => (
  <aside
    className="canvas-hover-details absolute space-y-1 rounded-md border bg-popover p-4 text-sm text-popover-foreground shadow-md"
    aria-label="Node preview"
  >
    <p className="font-mono text-xs text-muted-foreground">
      {[node.internal ? "Internal module" : node.kind, node.source]
        .filter(Boolean)
        .join(" · ")}
    </p>
    <h2 className="font-heading text-base font-semibold">{node.title}</h2>
    {node.description && <p className="leading-relaxed">{node.description}</p>}
    {bundled && <BundleContents nodes={bundled} />}
  </aside>
);

const SelectionTree = ({
  ids,
  graph,
  pathLinks,
  remove,
  clear,
  reset,
  inspect,
  focusNode,
  hovered,
}: {
  ids: ReadonlySet<string>;
  graph: GraphData;
  pathLinks: ReadonlySet<GraphLink>;
  remove: (id: string, trigger?: HTMLElement) => void;
  clear: () => void;
  reset: (() => void) | undefined;
  focusNode: (id: string | undefined) => void;
  inspect: (id: string | undefined) => void;
  hovered: string | undefined;
}) => {
  const resetButton = useRef<HTMLButtonElement>(null);
  return (
    <DisclosurePanel
      className="canvas-selection"
      title="Selection"
      meta={
        <span className="font-mono text-xs text-muted-foreground">
          ({ids.size})
        </span>
      }
      defaultOpen
    >
      <SelectionBranches
        graph={graph}
        selected={ids}
        remove={remove}
        pathLinks={pathLinks}
        inspect={inspect}
        focusNode={focusNode}
        hovered={hovered}
      />
      <div className="flex shrink-0 items-center justify-between gap-2 border-t p-2">
        <Button
          ref={resetButton}
          type="button"
          variant="ghost"
          size="sm"
          onClick={reset}
          disabled={!reset}
        >
          Reset to recipe
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={(event) => {
            if (event.detail === 0) {
              if (reset) resetButton.current?.focus();
              else
                event.currentTarget
                  .closest(".canvas-inspectors")
                  ?.querySelector<HTMLElement>(
                    '.canvas-catalog-panel [data-slot="collapsible-trigger"]',
                  )
                  ?.focus();
            }
            clear();
          }}
          disabled={ids.size === 0}
        >
          Clear all
        </Button>
      </div>
    </DisclosurePanel>
  );
};

const CanvasInspectors = ({
  preview,
  bundles,
  controls,
  reveal,
  ...selection
}: Parameters<typeof SelectionTree>[0] & {
  preview: GraphNode | undefined;
  reveal: string | undefined;
  controls: ReactNode;
  bundles: ReadonlyMap<string, GraphNode[]>;
}) => {
  const inspectors = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!reveal) return;
    const viewport = inspectors.current?.querySelector<HTMLElement>(
      ".canvas-selection .graph-selection-diagram",
    );
    const row = viewport?.querySelector(
      `[data-node-id="${CSS.escape(reveal)}"]`,
    );
    if (!viewport?.clientHeight || !row) return;
    const bounds = viewport.getBoundingClientRect();
    const item = row.getBoundingClientRect();
    if (item.top < bounds.top) viewport.scrollTop += item.top - bounds.top;
    else if (item.bottom > bounds.bottom)
      viewport.scrollTop += item.bottom - bounds.bottom;
  }, [reveal, selection.pathLinks]);

  return (
    <>
      <div ref={inspectors} className="canvas-inspectors">
        {controls}
        {(selection.ids.size > 0 || selection.reset) && (
          <SelectionTree {...selection} />
        )}
      </div>
      {preview && (
        <HoverDetails node={preview} bundled={bundles.get(preview.id)} />
      )}
    </>
  );
};

const neighborhood = (links: GraphLink[], focus: string | undefined) =>
  new Set([
    focus,
    ...links
      .filter((link) => touches(link, focus))
      .flatMap(({ source, target }) => [source, target]),
  ]);

const canvasFocus = (
  links: GraphLink[],
  focus: string | undefined,
  chains: ReturnType<typeof catalogChainLayout>,
) => {
  const focusedChains = new Set(chainsThrough(chains.chains, focus));
  const adjacent = neighborhood(links, focus);
  for (const { source, target } of focusedChains) {
    adjacent.add(source);
    adjacent.add(target);
  }
  return {
    focusedChains,
    adjacent,
    primary: chains.primary,
    memberships: chains.memberships,
  };
};

const CanvasLegend = () => (
  <div
    className="canvas-legend absolute rounded-md border bg-card px-3 py-2 text-xs text-card-foreground shadow-sm"
    aria-label="Graph legend"
  >
    <span>
      <i data-mark="target" /> Target
    </span>
    <span>
      <i data-mark="module" /> Module
    </span>
    <span>
      <i data-mark="internal" /> Internal module
    </span>
    <span>
      <i data-mark="bundle" /> Module bundle
    </span>
    <span>
      <i data-mark="support" /> Target support
    </span>
    <span>
      <i data-mark="relationship" /> Module relationship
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

const visibleInCanvas = (
  id: string,
  catalog: ReturnType<typeof catalogNeighborhood>,
  focus: string | undefined,
  adjacent: ReadonlySet<string | undefined>,
) => (catalog ? catalog.visible.has(id) : !focus || adjacent.has(id));

export const CatalogCanvas = ({
  graph: catalog,
  sources,
  highlightedCatalog,
  clearCatalog,
  controls,
  initialSelection,
}: {
  graph: GraphData;
  sources: readonly string[];
  highlightedCatalog: string | undefined;
  clearCatalog: () => void;
  controls: ReactNode;
  initialSelection: ReadonlySet<string> | undefined;
}) => {
  const bundled = useMemo(() => bundleInternalBranches(catalog), [catalog]);
  const { graph, bundles, representative } = bundled;
  const chains = useMemo(
    () =>
      catalogChainLayout(
        graph,
        catalogPositions(graph, { ...layout, catalogOrder: sources }),
      ),
    [graph, sources],
  );
  const { nodes } = chains;
  const positions = useMemo(
    () => new Map(nodes.map((node) => [node.id, node])),
    [nodes],
  );
  const indexBySource = new Map(sources.map((name, index) => [name, index]));
  const catalogFocus = catalogNeighborhood(graph, highlightedCatalog);
  const [selection, setSelection] = useState<ReadonlySet<string>>(
    () => initialSelection ?? new Set(),
  );
  const ids = useMemo(
    () =>
      new Set(
        [...selection]
          .map((id) => representative.get(id) ?? id)
          .filter((id) => positions.has(id)),
      ),
    [selection, positions, representative],
  );
  const picked = ids.size === 1 ? ids.values().next().value : undefined;
  const pathLinks = useMemo(
    () => selectionPaths(graph.links, ids),
    [graph.links, ids],
  );
  const pathNodes = new Set([
    ...ids,
    ...[...pathLinks].flatMap(({ source, target }) => [source, target]),
  ]);
  const [canvasHover, setCanvasHover] = useState<string>();
  const [rowHover, setRowHover] = useState<string>();
  const [focusedNode, setFocusedNode] = useState<string>();
  const hovered = rowHover ?? canvasHover ?? focusedNode;
  const [zoom, setZoom] = useState(1);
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
  const focus = catalogFocus ? undefined : picked;
  const { focusedChains, adjacent, primary, memberships } = canvasFocus(
    graph.links,
    focus,
    chains,
  );
  const hoverNeighbors = neighborhood(graph.links, hovered);
  hoverNeighbors.delete(hovered);
  const preview = positions.get(hovered ?? "");
  const targets = nodes.filter((node) => node.kind === "target");
  const ringTargets = [...targets].sort(catalogTargetOrder(sources));
  const width = 720 / zoom;
  const height = 620 / zoom;
  const removeSelection = (id: string) =>
    setSelection(
      (current) =>
        new Set(
          [...current].filter(
            (item) => (representative.get(item) ?? item) !== id,
          ),
        ),
    );
  const pickNode = (id: string) => {
    clearCatalog();
    if (ids.has(id)) removeSelection(id);
    else setSelection((current) => new Set([...current, id]));
  };
  const remove = (id: string, trigger?: HTMLElement) => {
    const panel =
      ids.size > 1 || initialSelection !== undefined
        ? ".canvas-selection"
        : ".canvas-catalog-panel";
    trigger
      ?.closest(".catalog-board")
      ?.querySelector<HTMLElement>(`${panel} [data-slot="collapsible-trigger"]`)
      ?.focus();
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
  const startPan = (event: PointerEvent<SVGSVGElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    const scale = event.currentTarget.getScreenCTM()?.a;
    if (!scale) return;
    suppressClick.current = false;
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
      if (event.pointerType !== "touch")
        setCanvasHover(nearestCanvasNode(event, nodes));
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

  return (
    <>
      <CanvasInspectors
        controls={controls}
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
        preview={preview}
        hovered={hovered}
        inspect={(id) => {
          if (id) setCanvasHover(undefined);
          setRowHover(id);
        }}
        focusNode={setFocusedNode}
        reveal={canvasHover ?? focusedNode}
        bundles={bundles}
      />
      <svg
        className="canvas-graph"
        data-hovered={Boolean(canvasHover)}
        data-panning={panning}
        aria-label="Catalog graph"
        role="group"
        style={
          {
            "--view-width": width,
            "--view-height": height,
            "--pan-x": pan.x,
            "--pan-y": pan.y,
          } as CSSProperties
        }
        viewBox={`${center.x + pan.x - width / 2} ${center.y + pan.y - height / 2} ${width} ${height}`}
        onPointerDown={startPan}
        onPointerMove={movePointer}
        onPointerUp={endPan}
        onPointerCancel={endPan}
        onLostPointerCapture={endPan}
        onPointerLeave={() => setCanvasHover(undefined)}
        onClick={(event) => {
          if (event.target !== event.currentTarget || suppressClick.current)
            return;
          const id = nearestCanvasNode(event, nodes);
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
        }}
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
          links={graph.links}
          positions={positions}
          hovered={hovered}
          focus={focus}
          primary={primary}
          focusedChains={focusedChains}
          adjacent={adjacent}
          catalogFocus={catalogFocus?.members}
          pathLinks={pathLinks}
        />
        {nodes.map((node) => {
          const index = indexBySource.get(node.source ?? "");
          return (
            <CanvasNode
              key={node.id}
              node={node}
              picked={ids.has(node.id)}
              hovered={hovered === node.id}
              hoverNeighbor={hoverNeighbors.has(node.id)}
              visible={
                pathNodes.has(node.id) ||
                visibleInCanvas(node.id, catalogFocus, focus, adjacent)
              }
              color={index === undefined ? undefined : catalogColor(index)}
              outlined={catalogFocus?.members.has(node.id) ?? false}
              shared={(memberships.get(node.id) ?? 0) > 1}
              bundled={bundles.has(node.id)}
              inspect={setFocusedNode}
              pick={pickNode}
            />
          );
        })}
      </svg>
      <CanvasLegend />
      <div
        className="canvas-zoom absolute rounded-md border bg-card p-1 text-card-foreground shadow-sm"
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
            setPan({ x: 0, y: 0 });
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
    </>
  );
};
