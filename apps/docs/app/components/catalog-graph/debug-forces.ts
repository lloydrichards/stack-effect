import type { Simulation, SimulationNodeDatum } from "d3-force";

export const forceDefaults = {
  layoutAnchor: 0.36,
  layoutCollision: 1,
  hubRepulsion: 1,
  hubRange: 115,
  selectionAnchor: 0.18,
  selectionLink: 0.12,
  selectionCollision: 1,
  pathClearance: 12,
};

export type ForceSettings = typeof forceDefaults;
export type ForceVectors = Map<string, { x: number; y: number }>;

export const settle = <Node extends SimulationNodeDatum & { id: string }>(
  simulation: Simulation<Node, undefined>,
  ticks: number,
  capture: boolean,
) => {
  if (!capture) {
    simulation.tick(ticks);
    return undefined;
  }
  simulation.tick(1);
  const vectors: ForceVectors = new Map(
    simulation
      .nodes()
      .map(({ id, vx, vy }) => [id, { x: vx ?? 0, y: vy ?? 0 }]),
  );
  simulation.tick(ticks - 1);
  return vectors;
};
