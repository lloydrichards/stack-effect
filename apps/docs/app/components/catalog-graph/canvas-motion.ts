import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CatalogLayout } from "~/workers/catalog-layout.worker";
import type { GraphLink } from "./data";
import { center } from "./layout";

type Positioned = CatalogLayout["chains"]["nodes"][number];
type Visible<T> = { item: T; opacity: number };
type Frame = {
  nodes: Map<string, Visible<Positioned>>;
  edges: Map<string, Visible<GraphLink>>;
  primary: ReadonlySet<GraphLink>;
  bundles: CatalogLayout["bundles"];
};

export const edgeKey = ({ source, target, kind }: GraphLink) =>
  JSON.stringify([source, target, kind]);

const mix = (from: number, to: number, t: number) => from + (to - from) * t;
const easeOut = (t: number) => 1 - (1 - t) ** 3;

const move = (from: Positioned, to: Positioned, t: number) => {
  const radius = mix(from.radius, to.radius, t);
  if (to.kind !== "target")
    return { ...to, radius, x: mix(from.x, to.x, t), y: mix(from.y, to.y, t) };

  const start = Math.atan2(from.y - center.y, from.x - center.x);
  const end = Math.atan2(to.y - center.y, to.x - center.x);
  const angle =
    start + Math.atan2(Math.sin(end - start), Math.cos(end - start)) * t;
  const distance = mix(
    Math.hypot(from.x - center.x, from.y - center.y),
    Math.hypot(to.x - center.x, to.y - center.y),
    t,
  );
  return {
    ...to,
    radius,
    x: center.x + Math.cos(angle) * distance,
    y: center.y + Math.sin(angle) * distance,
  };
};

const blend = <T>(
  from: Map<string, Visible<T>>,
  to: Map<string, Visible<T>>,
  elapsed: number,
  moveItem: (from: T, to: T, t: number) => T,
) => {
  const arrive = easeOut(Math.min(1, elapsed / 220));
  const leave = Math.min(1, elapsed / 150) ** 2;
  const travel = easeOut(Math.min(1, elapsed / 320));
  const result = new Map<string, Visible<T>>();
  for (const [id, next] of to) {
    const before = from.get(id);
    result.set(id, {
      item: before ? moveItem(before.item, next.item, travel) : next.item,
      opacity: mix(before?.opacity ?? 0, 1, arrive),
    });
  }
  if (leave < 1) {
    for (const [id, before] of from) {
      if (!to.has(id))
        result.set(id, { ...before, opacity: before.opacity * (1 - leave) });
    }
  }
  return result;
};

export const useCanvasMotion = (layout: CatalogLayout) => {
  const destination = useMemo<Frame>(
    () => ({
      nodes: new Map(
        layout.chains.nodes.map((item) => [item.id, { item, opacity: 1 }]),
      ),
      edges: new Map(
        layout.graph.links.map((item) => [edgeKey(item), { item, opacity: 1 }]),
      ),
      primary: layout.chains.primary,
      bundles: layout.bundles,
    }),
    [layout],
  );
  const [frame, setFrame] = useState<Frame>(() => ({
    nodes: new Map(),
    edges: new Map(),
    primary: new Set(),
    bundles: new Map(),
  }));
  const drawn = useRef(frame);
  useLayoutEffect(() => {
    drawn.current = frame;
  }, [frame]);

  useLayoutEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const from = drawn.current;
    const started = performance.now();
    const primary = new Set([
      ...[...from.primary].filter(
        (link) => !destination.edges.has(edgeKey(link)),
      ),
      ...destination.primary,
    ]);
    const bundles = new Map([
      ...[...from.bundles].filter(([id]) => !destination.nodes.has(id)),
      ...destination.bundles,
    ]);
    const duration =
      from.nodes.size === 0 ? 240 : destination.nodes.size === 0 ? 150 : 320;
    let request = 0;
    const finish = () => {
      cancelAnimationFrame(request);
      setFrame(destination);
    };
    const tick = (now: number) => {
      const elapsed = Math.max(0, now - started);
      if (elapsed >= duration) {
        finish();
        return;
      }
      setFrame({
        nodes: blend(from.nodes, destination.nodes, elapsed, move),
        edges: blend(from.edges, destination.edges, elapsed, (_, next) => next),
        primary,
        bundles,
      });
      request = requestAnimationFrame(tick);
    };

    const onPreferenceChange = () => {
      if (preference.matches) finish();
    };
    if (preference.matches) finish();
    else tick(started);
    preference.addEventListener("change", onPreferenceChange);
    return () => {
      cancelAnimationFrame(request);
      preference.removeEventListener("change", onPreferenceChange);
    };
  }, [destination]);

  return frame;
};
