import { LockKeyhole } from "lucide-react";
import type { HTMLAttributes, ReactNode } from "react";
import {
  Tree,
  TreeGroup,
  TreeItem,
  TreeLabel,
  TreeRow,
} from "~/components/atoms/tree";
import type {
  Branch,
  SelectionRoute,
} from "~/components/catalog-graph/selection-projection";
import { cn } from "~/lib/utils";

type SelectionRows = {
  selected: ReadonlySet<string>;
  required: ReadonlySet<string>;
  rowProps?: (id: string) => HTMLAttributes<HTMLDivElement>;
  renderAside?: (node: Branch["node"]) => ReactNode;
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
        <TreeRow size="sm" data-node-id={node.id} {...rows.rowProps?.(node.id)}>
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
              className={cn(
                "top-1/2",
                startsFork ? "-start-2 w-5.5" : "start-1.5 w-2",
                startsFork && branch.dependency && "border-dashed",
              )}
            />
          </span>
          <span className="flex min-w-11 flex-1 flex-wrap items-center gap-x-1 @min-[14rem]/selection:flex-nowrap rounded-sm in-data-[hovered=true]:bg-accent in-data-[hovered=true]:text-accent-foreground">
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
            {rows.renderAside?.(node)}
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

/** Shows selected items in bold and locks their automatic requirements. Rows are read-only by default. */
export const SelectionTree = ({
  routes,
  ...rows
}: SelectionRows & { routes: ReadonlyArray<SelectionRoute> }) => (
  <Tree
    className="@container/selection"
    mode="list"
    indentation={0}
    aria-label="Selection branches"
  >
    {routes.map((route) => (
      <SelectionItems key={route.branch.node.id} route={route} {...rows} />
    ))}
  </Tree>
);
