import { useId } from "react";
import { Button } from "~/components/atoms/button";
import {
  DisclosurePanel,
  DisclosurePanelContent,
  DisclosurePanelTrigger,
} from "~/components/atoms/disclosure-panel";
import {
  forceDefaults,
  type ForceSettings,
  type ForceVectors,
} from "./debug-forces";

export const PICK_RADIUS = 24;

export type DebugOptions = {
  settings: ForceSettings;
  cells: boolean;
  vectors: boolean;
};

export const debugDefaults: DebugOptions = {
  settings: forceDefaults,
  cells: false,
  vectors: false,
};

const sliders = {
  alphaDecay: ["Alpha decay", 0.15, 0.001],
  velocityDecay: ["Velocity decay", 1, 0.01],
  layoutTicks: ["Catalog ticks", 200, 1],
  selectionTicks: ["Selection ticks", 100, 1],
  layoutAnchor: ["Anchor strength", 1, 0.01],
  layoutCollision: ["Collision strength", 1, 0.01],
  hubRepulsion: ["Hub repulsion multiplier", 3, 0.05],
  hubRange: ["Hub repulsion range", 250, 1],
  selectionAnchor: ["Anchor strength", 1, 0.01],
  selectionLink: ["Link strength", 1, 0.01],
  selectionCollision: ["Collision strength", 1, 0.01],
  pathClearance: ["Path clearance", 60, 1],
} satisfies Record<keyof ForceSettings, [string, number, number]>;

export const GraphDebugPanel = ({
  options,
  change,
}: {
  options: DebugOptions;
  change: (options: DebugOptions) => void;
}) => {
  const id = useId();

  const slider = (key: keyof ForceSettings) => {
    const [label, max, step] = sliders[key];
    const value = options.settings[key];

    return (
      <label key={key} className="grid gap-1">
        <span className="flex justify-between gap-2">
          <span id={`${id}-${key}`}>{label}</span>
          <span aria-hidden="true" className="font-mono text-muted-foreground">
            {key === "alphaDecay" ? value.toFixed(4) : value}
          </span>
        </span>
        <input
          className="w-full accent-primary"
          type="range"
          aria-labelledby={`${id}-${key}`}
          min={0}
          max={max}
          step={step}
          value={key === "alphaDecay" ? value.toFixed(4) : value}
          onChange={(event) =>
            change({
              ...options,
              settings: {
                ...options.settings,
                [key]: event.currentTarget.valueAsNumber,
              },
            })
          }
        />
      </label>
    );
  };

  return (
    <DisclosurePanel
      className="canvas-panel absolute top-14 right-4.5 z-10 max-h-[calc(100%-8rem)] w-[min(18rem,48%)]"
      defaultOpen
    >
      <DisclosurePanelTrigger>Graph debug</DisclosurePanelTrigger>
      <DisclosurePanelContent>
        <div className="grid min-h-0 gap-3 overflow-y-auto overscroll-contain p-3 text-sm">
          <fieldset className="grid gap-2">
            <legend className="mb-1 font-semibold">Simulation</legend>
            {(
              [
                "alphaDecay",
                "velocityDecay",
                "layoutTicks",
                "selectionTicks",
              ] as const
            ).map(slider)}
          </fieldset>
          <fieldset className="grid gap-2">
            <legend className="mb-1 font-semibold">Catalog layout</legend>
            {(
              [
                "layoutAnchor",
                "layoutCollision",
                "hubRepulsion",
                "hubRange",
              ] as const
            ).map(slider)}
          </fieldset>
          <fieldset className="grid gap-2">
            <legend className="mb-1 font-semibold">Selection layout</legend>
            {(
              [
                "selectionAnchor",
                "selectionLink",
                "selectionCollision",
                "pathClearance",
              ] as const
            ).map(slider)}
          </fieldset>
          <fieldset className="grid gap-1">
            <legend className="mb-1 font-semibold">Canvas overlays</legend>
            {(
              [
                ["cells", "Voronoi pick and hover cells"],
                ["vectors", "First-tick motion"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={options[key]}
                  onChange={(event) =>
                    change({ ...options, [key]: event.currentTarget.checked })
                  }
                />
                {label}
              </label>
            ))}
          </fieldset>
        </div>
        <div className="flex shrink-0 items-center justify-between gap-2 border-t p-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => change(debugDefaults)}
          >
            Reset defaults
          </Button>
        </div>
      </DisclosurePanelContent>
    </DisclosurePanel>
  );
};

type Point = { x: number; y: number };

type Site = Point & { id: string };

type CanvasBounds = { x: number; y: number; width: number; height: number };

const pickCell = (
  site: Site,
  sites: readonly Site[],
  index: number,
  bounds: CanvasBounds,
) => {
  const left = bounds.x - site.x;
  const top = bounds.y - site.y;
  const right = left + bounds.width;
  const bottom = top + bounds.height;

  let polygon = [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];

  for (const [otherIndex, other] of sites.entries()) {
    if (otherIndex === index) continue;
    const dx = other.x - site.x;
    const dy = other.y - site.y;
    const distance = dx * dx + dy * dy;

    if (distance === 0 && otherIndex < index) return "";

    if (distance === 0) continue;

    const side = (p: Point) => p.x * dx + p.y * dy - distance / 2;
    polygon = polygon.flatMap((end, vertex) => {
      const start = polygon[(vertex + polygon.length - 1) % polygon.length];

      if (!start) return [];
      const a = side(start);
      const b = side(end);

      if (a <= 0 === b <= 0) return b <= 0 ? [end] : [];
      const t = a / (a - b);

      const crossing = {
        x: start.x + (end.x - start.x) * t,
        y: start.y + (end.y - start.y) * t,
      };

      return b <= 0 ? [crossing, end] : [crossing];
    });
  }

  return polygon.map(({ x, y }) => `${x},${y}`).join(" ");
};

export const GraphDebugOverlays = ({
  options,
  sites,
  hovered,
  vectors,
  bounds,
}: {
  options: DebugOptions;
  sites: readonly Site[];
  hovered: string | undefined;
  vectors: ForceVectors | undefined;
  bounds: CanvasBounds;
}) => {
  const id = useId();

  return (
    <g
      pointerEvents="none"
      aria-hidden="true"
      className="canvas-debug-overlays"
    >
      <defs>
        <marker
          id={`${id}-arrow`}
          viewBox="0 0 6 6"
          refX="6"
          refY="3"
          markerWidth="3"
          markerHeight="3"
          orient="auto"
        >
          <path d="M0 0L6 3L0 6Z" fill="currentColor" />
        </marker>
      </defs>
      {sites.map((site, index) => {
        const vector = options.vectors ? vectors?.get(site.id) : undefined;
        const magnitude = vector ? Math.hypot(vector.x, vector.y) : 0;
        const scale = Math.min(2, 18 / (magnitude || 1));
        const cell = options.cells ? pickCell(site, sites, index, bounds) : "";
        const cellClip = `${id}-hover-cell-${index}`;

        return (
          <g key={site.id} transform={`translate(${site.x}, ${site.y})`}>
            {cell && (
              <>
                <polygon points={cell} />
                <clipPath id={cellClip}>
                  <polygon points={cell} />
                </clipPath>
                <circle
                  r={PICK_RADIUS}
                  clipPath={`url(#${cellClip})`}
                  data-hovered={site.id === hovered}
                />
              </>
            )}
            {vector && magnitude > 0.05 && (
              <line
                x2={vector.x * scale}
                y2={vector.y * scale}
                markerEnd={`url(#${id}-arrow)`}
              />
            )}
          </g>
        );
      })}
    </g>
  );
};
