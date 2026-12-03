import type { Simulation, SimulationNodeDatum } from "d3-force";

export const forceDefaults = {
  alphaDecay: 1 - 0.001 ** (1 / 300),
  velocityDecay: 0.4,
  layoutTicks: 100,
  selectionTicks: 24,
  layoutAnchor: 0.36,
  layoutCollision: 1,
  hubRepulsion: 1,
  hubRange: 115,
  selectionAnchor: 0.18,
  selectionLink: 0.12,
  selectionCollision: 1,
  pathClearance: 30,
};

export type ForceSettings = typeof forceDefaults;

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

export type ForceVectors = Map<string, { x: number; y: number }>;

export const settle = <Node extends SimulationNodeDatum & { id: string }>(
  simulation: Simulation<Node, undefined>,
  ticks: number,
  capture: boolean,
  settings: ForceSettings,
) => {
  simulation
    .alphaDecay(settings.alphaDecay)
    .velocityDecay(settings.velocityDecay);

  if (!capture || ticks === 0) {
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
