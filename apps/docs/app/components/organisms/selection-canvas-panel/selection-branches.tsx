import { LockKeyhole, X } from "lucide-react";
import { useMemo, type Ref } from "react";
import { Button } from "~/components/atoms/button";
import {
  Tree,
  TreeBranch,
  TreeGroup,
  TreeItem,
  TreeLabel,
  TreeNodeIcon,
  TreeRow,
} from "~/components/atoms/tree";
import type { GraphData, GraphLink } from "~/components/catalog-graph/data";
import {
  projectSelection,
  type Branch,
} from "~/components/catalog-graph/selection-projection";

type SelectionRows = {
  selected: ReadonlySet<string>;
  required: ReadonlySet<string>;
  remove: (id: string, keyboard: boolean) => void;
  focusNode: (id: string | undefined) => void;
  inspect: (id: string | undefined) => void;
  hovered: string | undefined;
};

const guideStroke = (
  branch: Branch | undefined,
  style = branch?.dependency ? "dashed" : "solid",
) =>
  branch?.onPath
    ? `2px ${style} var(--color-graph-route)`
    : `1px ${style} var(--muted-foreground)`;

const SelectionItems = ({
  branches,
  ...rows
}: SelectionRows & { branches: Branch[] }) =>
  branches.map((branch, index) => {
    const { node, children, incoming } = branch;
    const selected = rows.selected.has(node.id);
    const outgoing = children[0];
    const sibling = branches[index + 1];
    // The elbow and node icon paint separate borders, each with its own dash pattern.
    const horizontalStroke = guideStroke(incoming ? branch : outgoing, "solid");

    return (
      <TreeItem
        key={node.id}
        root={!incoming}
        style={{
          "--tree-incoming-stroke": guideStroke(incoming ? branch : outgoing),
          "--tree-outgoing-stroke": guideStroke(outgoing),
          // The rail alongside this branch leads to its next sibling.
          "--tree-guide-stroke": guideStroke(sibling),
        }}
      >
        {incoming && (
          <TreeBranch
            variant={sibling ? "fork" : "elbow"}
            style={{ "--tree-elbow": horizontalStroke }}
          />
        )}
        <TreeRow
          size="sm"
          data-node-id={node.id}
          data-hovered={rows.hovered === node.id}
          tabIndex={selected ? undefined : 0}
          onPointerEnter={(event) => {
            if (event.pointerType !== "touch") rows.inspect(node.id);
          }}
          onPointerLeave={() => rows.inspect(undefined)}
          onFocus={() => rows.focusNode(node.id)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget))
              rows.focusNode(undefined);
          }}
          onClick={(event) => {
            if (
              event.nativeEvent instanceof PointerEvent &&
              event.nativeEvent.pointerType === "touch" &&
              !(
                event.target instanceof Element &&
                event.target.closest("button")
              )
            ) {
              rows.inspect(node.id);
            }
          }}
        >
          <TreeNodeIcon
            style={{ "--tree-incoming-stroke": horizontalStroke }}
          />
          <span className="flex min-w-11 flex-1 flex-wrap items-center gap-x-1 rounded-sm in-data-[hovered=true]:bg-accent in-data-[hovered=true]:text-accent-foreground">
            <TreeLabel variant={selected ? undefined : "muted"}>
              {selected ? (
                <strong className="font-semibold">{node.title}</strong>
              ) : (
                node.title
              )}
              {!selected && rows.required.has(node.id) && (
                <span
                  className="ms-1 inline-flex align-text-bottom"
                  title="Automatically included requirement"
                  role="img"
                  aria-label="Automatically included requirement"
                >
                  <LockKeyhole className="size-3.5" aria-hidden="true" />
                </span>
              )}
            </TreeLabel>
            {selected && (
              <Button
                type="button"
                variant="ghost-destructive"
                size="icon-compact"
                aria-label={`Remove ${node.title}`}
                onClick={(event) => rows.remove(node.id, event.detail === 0)}
              >
                <X aria-hidden="true" />
              </Button>
            )}
          </span>
        </TreeRow>
        {children.length > 0 && (
          <TreeGroup>
            <SelectionItems branches={children} {...rows} />
          </TreeGroup>
        )}
      </TreeItem>
    );
  });

export const SelectionBranches = ({
  graph,
  diagramRef,
  pathLinks,
  ...rows
}: Omit<SelectionRows, "required"> & {
  graph: GraphData;
  diagramRef: Ref<HTMLDivElement>;
  pathLinks: ReadonlySet<GraphLink>;
}) => {
  const { branches, required } = useMemo(
    () => projectSelection(graph, rows.selected, pathLinks),
    [graph, rows.selected, pathLinks],
  );

  return (
    <div ref={diagramRef} className="min-h-0 overflow-auto p-2">
      {rows.selected.size === 0 ? (
        <p className="px-2 py-1 text-sm text-muted-foreground">
          No targets or modules selected.
        </p>
      ) : (
        <Tree mode="list" indentation={10} aria-label="Selection branches">
          <SelectionItems branches={branches} required={required} {...rows} />
        </Tree>
      )}
    </div>
  );
};
