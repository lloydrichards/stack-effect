import { LockKeyhole, X } from "lucide-react";
import { useMemo, type Ref } from "react";
import { Button } from "~/components/atoms/button";
import {
  Tree,
  TreeGroup,
  TreeItem,
  TreeLabel,
  TreeRow,
} from "~/components/atoms/tree";
import type { GraphData, GraphLink } from "~/components/catalog-graph/data";
import {
  projectSelection,
  type Branch,
  type SelectionRoute,
} from "~/components/catalog-graph/selection-projection";
import { cn } from "~/lib/utils";

type SelectionRows = {
  selected: ReadonlySet<string>;
  required: ReadonlySet<string>;
  remove: (id: string, keyboard: boolean) => void;
  focusNode: (id: string | undefined) => void;
  inspect: (id: string | undefined) => void;
  hovered: string | undefined;
};

type GuideProps = {
  branch: Branch | undefined;
  className: string;
};

const VerticalGuide = ({ branch, className }: GuideProps) =>
  branch && (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute",
        branch.onPath
          ? "border-s-2 border-graph-route"
          : "border-s border-muted-foreground",
        branch.dependency ? "border-dashed" : "border-solid",
        className,
      )}
    />
  );

const HorizontalGuide = ({ branch, className }: GuideProps) =>
  branch && (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute border-solid",
        branch.onPath
          ? "border-t-2 border-graph-route"
          : "border-t border-muted-foreground",
        className,
      )}
    />
  );

const routeSteps = (route: SelectionRoute) => {
  const steps = [route];

  for (let next = route.next; next; next = next.next) steps.push(next);

  return steps;
};

const SelectionItems = ({
  route,
  parentGuide,
  ...rows
}: SelectionRows & {
  route: SelectionRoute;
  parentGuide?: Branch | undefined;
}) =>
  routeSteps(route).map(({ branch, next, forks }, index) => {
    const { node, incoming } = branch;
    const selected = rows.selected.has(node.id);

    const outgoing = next?.branch;
    const startsFork = parentGuide !== undefined && index === 0;

    return (
      <TreeItem key={node.id} className="relative">
        <VerticalGuide branch={parentGuide} className="inset-y-0 -start-2" />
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
          <span aria-hidden="true" className="pointer-events-none w-4 shrink-0">
            <VerticalGuide
              branch={incoming && !startsFork ? branch : undefined}
              className="top-0 bottom-1/2 start-1.5"
            />
            <VerticalGuide
              branch={outgoing}
              className="top-1/2 bottom-0 start-1.5"
            />
            <HorizontalGuide
              branch={incoming ? branch : outgoing}
              className="top-1/2 start-1.5 w-2"
            />
            {startsFork && (
              <HorizontalGuide
                branch={branch}
                className="top-1/2 -start-2 w-3.5"
              />
            )}
          </span>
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
        {forks.length > 0 && (
          <TreeGroup className="ms-3.5">
            {forks.map((fork) => (
              <SelectionItems
                key={fork.branch.node.id}
                route={fork}
                parentGuide={outgoing}
                {...rows}
              />
            ))}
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
  const { routes, required } = useMemo(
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
        <Tree mode="list" indentation={0} aria-label="Selection branches">
          {routes.map((route) => (
            <SelectionItems
              key={route.branch.node.id}
              route={route}
              required={required}
              {...rows}
            />
          ))}
        </Tree>
      )}
    </div>
  );
};
