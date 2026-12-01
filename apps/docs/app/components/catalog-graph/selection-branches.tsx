import { LockKeyhole, X } from "lucide-react";
import { useMemo, type Ref } from "react";
import { Button } from "~/components/ui/button";
import type { GraphData, GraphLink, GraphNode } from "./data";
import "./selection-branches.css";
import { projectSelection, type Branch } from "./selection-projection";

const BranchLabel = ({
  node,
  selected,
  required,
  remove,
}: {
  node: GraphNode;
  selected: boolean;
  required: boolean;
  remove: (id: string, keyboard: boolean) => void;
}) => (
  <div className="graph-tree-node" data-selected={selected}>
    <span>{node.title}</span>
    {selected ? (
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="h-7 min-h-0 w-8 min-w-0"
        aria-label={`Remove ${node.title}`}
        onClick={(event) => remove(node.id, event.detail === 0)}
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
  remove: (id: string, keyboard: boolean) => void;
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
            className="h-8 ps-(--branch-indent)"
            style={{ "--branch-indent": `${x + laneWidth}px` }}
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
  diagramRef,
  selected,
  remove,
  pathLinks,
  inspect,
  focusNode,
  hovered,
}: {
  graph: GraphData;
  diagramRef: Ref<HTMLDivElement>;
  selected: ReadonlySet<string>;
  remove: (id: string, keyboard: boolean) => void;
  pathLinks: ReadonlySet<GraphLink>;
  focusNode?: ((id: string | undefined) => void) | undefined;
  inspect?: ((id: string | undefined) => void) | undefined;
  hovered?: string | undefined;
}) => {
  const { branches, required } = useMemo(
    () => projectSelection(graph, selected, pathLinks),
    [graph, selected, pathLinks],
  );
  return (
    <div ref={diagramRef} className="graph-selection-diagram">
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
