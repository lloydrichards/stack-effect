import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { DisclosurePanel } from "~/components/molecules/disclosure-panel";
import { Button } from "~/components/ui/button";
import type { GraphData, GraphLink, GraphNode } from "./data";
import { SelectionBranches } from "./selection-branches";

const BundleContents = ({ nodes }: { nodes: GraphNode[] }) => (
  <div className="canvas-bundle-members">
    <p className="font-mono text-xs text-muted-foreground">
      Internal modules in this bundle
    </p>
    <ul>
      {nodes.map((node) => (
        <li key={node.id}>{node.title}</li>
      ))}
    </ul>
  </div>
);

const HoverDetails = ({
  node,
  bundled,
  pinned,
}: {
  node: GraphNode;
  bundled: GraphNode[] | undefined;
  pinned: boolean;
}) => (
  <aside
    className="canvas-hover-details absolute space-y-1 rounded-md border bg-popover p-4 text-sm text-popover-foreground shadow-md"
    aria-label="Node preview"
    data-pinned={pinned}
    tabIndex={pinned ? 0 : undefined}
  >
    <p className="font-mono text-xs text-muted-foreground">
      {[node.internal ? "Internal module" : node.kind, node.source]
        .filter(Boolean)
        .join(" · ")}
    </p>
    <h2 className="font-heading text-base font-semibold">{node.title}</h2>
    {!node.internal && (
      <p className="text-xs text-muted-foreground">
        {node.templateLines.toLocaleString()} template{" "}
        {node.templateLines === 1 ? "line" : "lines"}
      </p>
    )}
    {node.description && <p className="leading-relaxed">{node.description}</p>}
    {bundled && <BundleContents nodes={bundled} />}
  </aside>
);

const SelectionTree = ({
  ids,
  graph,
  pathLinks,
  remove,
  clear,
  reset,
  inspect,
  focusNode,
  hovered,
  reveal,
  catalogTrigger,
}: {
  ids: ReadonlySet<string>;
  graph: GraphData;
  pathLinks: ReadonlySet<GraphLink>;
  remove: (id: string) => void;
  clear: () => void;
  reset: (() => void) | undefined;
  focusNode: (id: string | undefined) => void;
  inspect: (id: string | undefined) => void;
  hovered: string | undefined;
  reveal: string | undefined;
  catalogTrigger: RefObject<HTMLButtonElement | null>;
}) => {
  const resetButton = useRef<HTMLButtonElement>(null);
  const selectionTrigger = useRef<HTMLButtonElement>(null);
  const diagram = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const viewport = diagram.current;
    if (!reveal || !viewport?.clientHeight) return;
    const row = viewport.querySelector(
      `[data-node-id="${CSS.escape(reveal)}"]`,
    );
    if (!row) return;
    const bounds = viewport.getBoundingClientRect();
    const item = row.getBoundingClientRect();
    if (item.top < bounds.top) viewport.scrollTop += item.top - bounds.top;
    else if (item.bottom > bounds.bottom)
      viewport.scrollTop += item.bottom - bounds.bottom;
  }, [reveal, pathLinks]);
  return (
    <DisclosurePanel
      triggerRef={selectionTrigger}
      className="canvas-selection"
      title="Selection"
      meta={
        <span className="font-mono text-xs text-muted-foreground">
          ({ids.size})
        </span>
      }
      defaultOpen
    >
      <SelectionBranches
        graph={graph}
        selected={ids}
        diagramRef={diagram}
        remove={(id, keyboard) => {
          if (keyboard) {
            const destination =
              ids.size > 1 || reset ? selectionTrigger : catalogTrigger;
            destination.current?.focus();
          }
          remove(id);
        }}
        pathLinks={pathLinks}
        inspect={inspect}
        focusNode={focusNode}
        hovered={hovered}
      />
      <div className="flex shrink-0 items-center justify-between gap-2 border-t p-2">
        <Button
          ref={resetButton}
          type="button"
          variant="ghost"
          size="sm"
          onClick={reset}
          disabled={!reset}
        >
          Reset to recipe
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={(event) => {
            if (event.detail === 0) {
              if (reset) resetButton.current?.focus();
              else catalogTrigger.current?.focus();
            }
            clear();
          }}
          disabled={ids.size === 0}
        >
          Clear all
        </Button>
      </div>
    </DisclosurePanel>
  );
};

export const CanvasInspectors = ({
  preview,
  pinnedPreview,
  bundles,
  controls,
  ...selection
}: Parameters<typeof SelectionTree>[0] & {
  preview: GraphNode | undefined;
  pinnedPreview: boolean;
  controls: ReactNode;
  bundles: ReadonlyMap<string, GraphNode[]>;
}) => {
  return (
    <>
      <div className="canvas-inspectors">
        {controls}
        {(selection.ids.size > 0 || selection.reset) && (
          <SelectionTree {...selection} />
        )}
      </div>
      {preview && (
        <HoverDetails
          node={preview}
          pinned={pinnedPreview}
          bundled={bundles.get(preview.id)}
        />
      )}
    </>
  );
};
