import type { catalogPositions } from "./layout";

type Positioned = ReturnType<typeof catalogPositions>[number];

type Point = Pick<Positioned, "x" | "y">;

export const interpolate = (from: Point, to: Point, t: number): Point => ({
  x: from.x + (to.x - from.x) * t,
  y: from.y + (to.y - from.y) * t,
});

export const bendToward = (
  from: Point,
  to: Point,
  point: Point,
  branch: Point,
  weight: number,
): Point => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);

  if (length === 0) return point;
  const normal = { x: -dy / length, y: dx / length };

  const side =
    (branch.x - point.x) * normal.x + (branch.y - point.y) * normal.y;

  const offset =
    Math.sign(side) * Math.min(Math.abs(side) * weight, length * 0.15);

  return { x: point.x + normal.x * offset, y: point.y + normal.y * offset };
};
