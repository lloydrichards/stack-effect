import { catalogColor } from "./catalog-marks";
import type { GraphNode } from "./data";
import { center, ringRadius } from "./layout";

export const CatalogBands = ({
  targets,
  sources,
  highlighted,
}: {
  targets: GraphNode[];
  sources: readonly string[];
  highlighted: string | undefined;
}) => {
  const bands = new Map<string, { start: number; count: number }>();
  for (const [index, target] of targets.entries()) {
    if (!target.source) continue;
    const band = bands.get(target.source) ?? { start: index, count: 0 };
    band.count++;
    bands.set(target.source, band);
  }
  const circumference = 2 * Math.PI * ringRadius;
  const spacing = circumference / Math.max(1, targets.length);
  return (
    <g aria-hidden="true" className="canvas-catalog-bands">
      {sources.map((source, index) => {
        const band = bands.get(source);
        if (!band) return null;
        const length = (band.count - 0.38) * spacing;
        const angle = ((band.start - 0.31) / targets.length) * 360 - 90;
        return (
          <circle
            key={source}
            data-catalog={source}
            data-muted={highlighted !== undefined && highlighted !== source}
            cx={center.x}
            cy={center.y}
            r={ringRadius}
            stroke={catalogColor(index)}
            strokeDasharray={`${length} ${circumference - length}`}
            transform={`rotate(${angle}, ${center.x}, ${center.y})`}
          />
        );
      })}
    </g>
  );
};
