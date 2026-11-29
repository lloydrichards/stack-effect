import { LockKeyhole, X } from "lucide-react";
import { useMemo } from "react";
import { Button } from "~/components/ui/button";
import type { GraphData, GraphLink, GraphNode } from "./data";
import "./selection-branches.css";

const shortestPath = (links: GraphLink[], from: string, to: string) => {
  const queue = [from];
  const previous = new Map<string, { node: string; link: GraphLink }>();
  const visited = new Set(queue);
  for (const node of queue) {
    if (node === to) {
      const path: GraphLink[] = [];
      for (let step = previous.get(to); step; step = previous.get(step.node)) {
        path.push(step.link);
      }
      return path.reverse();
    }
    for (const link of links) {
      if (link.source !== node && link.target !== node) continue;
      const next = link.source === node ? link.target : link.source;
      if (visited.has(next)) continue;
      visited.add(next);
      previous.set(next, { node, link });
      queue.push(next);
    }
  }
  return undefined;
};

export const selectionPaths = (
  links: GraphLink[],
  ids: ReadonlySet<string>,
) => {
  const roots: string[] = [];
  const result = new Set<GraphLink>();
  for (const id of [...ids].sort()) {
    const path = roots
      .map((root) => shortestPath(links, root, id))
      .find((candidate) => candidate !== undefined);
    if (!path) roots.push(id);
    else for (const link of path) result.add(link);
  }
  return result;
};

const orientRoutes = (
  pathLinks: ReadonlySet<GraphLink>,
  selected: ReadonlySet<string>,
  connect: (parent: string, child: string, link: GraphLink) => void,
) => {
  // Canvas routes can cross support links in either direction. Orient those
  // links from a selected endpoint before attaching the dependency branches.
  const route = new Map<string, GraphLink[]>();
  for (const link of pathLinks) {
    const { source, target } = link;
    route.set(source, [...(route.get(source) ?? []), link]);
    route.set(target, [...(route.get(target) ?? []), link]);
  }
  const visited = new Set<string>();
  const visit = (root: string) => {
    const queue = [root];
    visited.add(root);
    for (const parent of queue) {
      for (const link of route.get(parent) ?? []) {
        const child = link.source === parent ? link.target : link.source;
        if (visited.has(child)) continue;
        visited.add(child);
        connect(parent, child, link);
        queue.push(child);
      }
    }
  };

  for (const root of [...selected].sort()) {
    if (route.has(root) && !visited.has(root)) visit(root);
  }

  return visited;
};

const childrenByParent = (
  graph: GraphData,
  pathLinks: ReadonlySet<GraphLink>,
  selected: ReadonlySet<string>,
) => {
  const children = new Map<string, Map<string, GraphLink>>();
  const add = (parent: string, child: string, link: GraphLink) => {
    const siblings = children.get(parent) ?? new Map<string, GraphLink>();
    if (!siblings.has(child) || link.kind === "supportedOn")
      siblings.set(child, link);
    children.set(parent, siblings);
  };

  const visited = orientRoutes(pathLinks, selected, add);

  for (const link of graph.links) {
    if (pathLinks.has(link)) continue;
    const { source, target, kind } = link;
    if (pathLinks.size > 0 && kind !== "requiredModule") continue;
    const [parent, child] =
      kind === "supportedOn" || kind === "childOf"
        ? [target, source]
        : [source, target];
    if (!visited.has(child)) add(parent, child, link);
  }
  return children;
};

// Reachability follows requirements only. Support and containment still appear in the induced graph.
const withRequirements = (graph: GraphData, selected: ReadonlySet<string>) => {
  const ids = new Set(selected);
  for (const id of ids) {
    for (const link of graph.links) {
      if (link.source === id && link.kind === "requiredModule")
        ids.add(link.target);
    }
  }
  return ids;
};

const isolate = (graph: GraphData, ids: ReadonlySet<string>): GraphData => ({
  nodes: graph.nodes.filter(({ id }) => ids.has(id)),
  links: graph.links.filter(
    ({ source, target }) => ids.has(source) && ids.has(target),
  ),
});

type Branch = {
  node: GraphNode;
  onPath: boolean;
  dependency: boolean;
  incoming: GraphLink | undefined;
  children: Branch[];
};

const projectTree = (
  graph: GraphData,
  pathLinks: ReadonlySet<GraphLink>,
  selected: ReadonlySet<string>,
) => {
  const children = childrenByParent(graph, pathLinks, selected);
  const hasParent = new Set(
    [...children.values()].flatMap((ids) => [...ids.keys()]),
  );
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const expanded = new Set<string>();
  const visit = (node: GraphNode, incoming?: GraphLink): Branch => {
    expanded.add(node.id);
    return {
      node,
      incoming,
      onPath: incoming !== undefined && pathLinks.has(incoming),
      dependency: incoming !== undefined && incoming.kind !== "supportedOn",
      children: [...(children.get(node.id) ?? [])]
        .sort(
          ([a, onA], [b, onB]) =>
            Number(pathLinks.has(onB)) - Number(pathLinks.has(onA)) ||
            a.localeCompare(b),
        )
        .flatMap(([id, highlighted]) => {
          const child = nodes.get(id);
          return child && !expanded.has(id) ? [visit(child, highlighted)] : [];
        }),
    };
  };

  const ordered = [...graph.nodes].sort((a, b) => a.id.localeCompare(b.id));
  const roots = ordered
    .filter(({ id }) => !hasParent.has(id))
    .flatMap((node) => (expanded.has(node.id) ? [] : [visit(node)]));
  for (const node of ordered) {
    if (!expanded.has(node.id)) roots.push(visit(node));
  }
  return roots;
};

const BranchLabel = ({
  node,
  selected,
  required,
  remove,
}: {
  node: GraphNode;
  selected: boolean;
  required: boolean;
  remove: (id: string, trigger?: HTMLElement) => void;
}) => (
  <div className="graph-tree-node" data-selected={selected}>
    <span>{node.title}</span>
    {selected ? (
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="h-7 min-h-0 w-8 min-w-0 rounded-md"
        aria-label={`Remove ${node.title}`}
        onClick={(event) =>
          remove(node.id, event.detail === 0 ? event.currentTarget : undefined)
        }
      >
        <X size={14} aria-hidden="true" />
      </Button>
    ) : (
      required && (
        <span
          title="Automatically included requirement"
          role="img"
          aria-label="Automatically included requirement"
        >
          <LockKeyhole size={14} aria-hidden="true" />
        </span>
      )
    )}
  </div>
);

const rowHeight = 32;
const laneWidth = 20;

type TrunkRow = {
  branch: Branch;
  x: number;
  y: number;
  children: TrunkRow[];
};

const positionTrunk = (branches: Branch[]) => {
  const rows: TrunkRow[] = [];
  const visit = (branch: Branch, x: number): TrunkRow => {
    const row: TrunkRow = {
      branch,
      x,
      y: (rows.length + 0.5) * rowHeight,
      children: [],
    };
    rows.push(row);
    for (const child of branch.children) {
      const straight = branch.children.length === 1 && child.onPath;
      row.children.push(visit(child, straight ? x : x + laneWidth));
    }
    return row;
  };
  for (const branch of branches) visit(branch, 5);
  return rows;
};

const TrunkLinks = ({ row: { x, y, children } }: { row: TrunkRow }) =>
  children.map((child, index) => {
    // Each arm owns the stretch of the rail since the preceding junction.
    const start = children[index - 1]?.y ?? y;
    return (
      <path
        key={child.branch.node.id}
        d={`M ${x} ${start} V ${child.y} H ${child.x}`}
        className="graph-trunk-link"
        data-path={child.branch.onPath}
        data-source={child.branch.incoming?.source}
        data-target={child.branch.incoming?.target}
        data-kind={child.branch.incoming?.kind}
        strokeDasharray={child.branch.dependency ? "3 2" : undefined}
      />
    );
  });

const Trunk = ({
  branches,
  selected,
  required,
  remove,
  inspect,
  focusNode,
  hovered,
}: {
  branches: Branch[];
  selected: ReadonlySet<string>;
  required: ReadonlySet<string>;
  remove: (id: string, trigger?: HTMLElement) => void;
  focusNode?: ((id: string | undefined) => void) | undefined;
  inspect?: ((id: string | undefined) => void) | undefined;
  hovered?: string | undefined;
}) => {
  const rows = positionTrunk(branches);
  const width = Math.max(0, ...rows.map(({ x }) => x)) + laneWidth;
  const height = rows.length * rowHeight;
  return (
    <div className="graph-trunk">
      <svg width={width} height={height} aria-hidden="true">
        {rows.map((row) => (
          <TrunkLinks key={row.branch.node.id} row={row} />
        ))}
        {rows.map(({ branch, x, y, children }) => {
          const outgoing = children[0]?.branch;
          const onPath = branch.onPath || outgoing?.onPath;
          return selected.has(branch.node.id) ? (
            <path
              key={branch.node.id}
              className="graph-trunk-link"
              data-path={onPath}
              d={`M ${x} ${y} h 16`}
              strokeDasharray={
                (branch.incoming ? branch.dependency : outgoing?.dependency)
                  ? "3 2"
                  : undefined
              }
            />
          ) : (
            <circle
              key={branch.node.id}
              className="graph-trunk-dot"
              data-path={onPath}
              cx={x}
              cy={y}
              r={3}
            />
          );
        })}
      </svg>
      <ul aria-label="Selection branches">
        {rows.map(({ branch, x }) => (
          <li
            key={branch.node.id}
            data-node-id={branch.node.id}
            data-hovered={hovered === branch.node.id}
            tabIndex={
              inspect ? (selected.has(branch.node.id) ? -1 : 0) : undefined
            }
            onPointerEnter={(event) => {
              if (event.pointerType !== "touch") inspect?.(branch.node.id);
            }}
            onPointerLeave={() => inspect?.(undefined)}
            onFocus={() => focusNode?.(branch.node.id)}
            onClick={(event) => {
              if (
                event.nativeEvent instanceof PointerEvent &&
                event.nativeEvent.pointerType === "touch" &&
                !(
                  event.target instanceof Element &&
                  event.target.closest("button")
                )
              ) {
                inspect?.(branch.node.id);
              }
            }}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget))
                focusNode?.(undefined);
            }}
            style={{ paddingInlineStart: x + laneWidth, height: rowHeight }}
          >
            <BranchLabel
              node={branch.node}
              selected={selected.has(branch.node.id)}
              required={required.has(branch.node.id)}
              remove={remove}
            />
          </li>
        ))}
      </ul>
    </div>
  );
};

export const SelectionBranches = ({
  graph,
  selected,
  remove,
  pathLinks,
  inspect,
  focusNode,
  hovered,
}: {
  graph: GraphData;
  selected: ReadonlySet<string>;
  remove: (id: string, trigger?: HTMLElement) => void;
  pathLinks: ReadonlySet<GraphLink>;
  focusNode?: ((id: string | undefined) => void) | undefined;
  inspect?: ((id: string | undefined) => void) | undefined;
  hovered?: string | undefined;
}) => {
  const { branches, required } = useMemo(() => {
    const required = withRequirements(graph, selected);
    const included = new Set(required);
    for (const { source, target } of pathLinks) {
      included.add(source);
      included.add(target);
    }
    return {
      branches: projectTree(isolate(graph, included), pathLinks, selected),
      required,
    };
  }, [graph, selected, pathLinks]);
  return (
    <div className="graph-selection-diagram">
      <Trunk
        branches={branches}
        selected={selected}
        required={required}
        remove={remove}
        inspect={inspect}
        focusNode={focusNode}
        hovered={hovered}
      />
    </div>
  );
};
