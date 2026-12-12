import { catalogColor } from "./catalog-colors";
import { center, ringRadius } from "./layout";

type RingTarget = {
  id: string;
  source?: string | undefined;
  x: number;
  y: number;
  opacity: number;
};

export const CatalogBands = ({
  targets,
  sources,
  highlighted,
}: {
  targets: Array<RingTarget>;
  sources: ReadonlyArray<string>;
  highlighted: string | undefined;
}) => {
  const ring = targets
    .map((target) => ({
      ...target,
      angle: Math.atan2(target.y - center.y, target.x - center.x),
    }))
    .sort((a, b) => a.angle - b.angle);

  const turn = 2 * Math.PI;
  const circumference = turn * ringRadius;

  return (
    <g aria-hidden="true" className="canvas-catalog-bands">
      {ring.map((target, index) => {
        const previous = ring[index - 1] ?? ring.at(-1);
        const next = ring[index + 1] ?? ring[0];

        if (!previous || !next) return null;
        const before = target.angle - previous.angle + (index === 0 ? turn : 0);

        const after =
          next.angle - target.angle + (index === ring.length - 1 ? turn : 0);

        const start =
          target.angle -
          before *
            (previous.source === target.source && ring.length > 1 ? 0.5 : 0.31);

        const end =
          target.angle +
          after *
            (next.source === target.source && ring.length > 1 ? 0.5 : 0.31);

        const length = (end - start) * ringRadius;

        return (
          <circle
            key={target.id}
            data-catalog={target.source}
            data-muted={
              highlighted !== undefined && highlighted !== target.source
            }
            className="opacity-(--band-opacity)"
            style={{
              "--band-opacity":
                target.opacity *
                (highlighted !== undefined && highlighted !== target.source
                  ? 0.28
                  : 1),
            }}
            cx={center.x}
            cy={center.y}
            r={ringRadius}
            stroke={catalogColor(
              Math.max(0, sources.indexOf(target.source ?? "")),
            )}
            strokeDasharray={`${length} ${circumference - length}`}
            transform={`rotate(${(start * 180) / Math.PI}, ${center.x}, ${center.y})`}
          />
        );
      })}
    </g>
  );
};
