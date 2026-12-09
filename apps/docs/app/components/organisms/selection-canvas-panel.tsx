import { useEffect, useRef, type RefObject } from "react";
import { Button } from "~/components/atoms/button";
import {
  DisclosurePanel,
  DisclosurePanelContent,
  DisclosurePanelTrigger,
} from "~/components/atoms/disclosure-panel";
import type { GraphData, GraphLink } from "~/components/catalog-graph/data";
import { SelectionBranches } from "./selection-canvas-panel/selection-branches";

/** Shows the current graph selection and its automatically included requirements. */
export const SelectionCanvasPanel = ({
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
    <DisclosurePanel className="canvas-panel" defaultOpen>
      <DisclosurePanelTrigger
        ref={selectionTrigger}
        meta={
          <span className="font-mono text-xs text-muted-foreground @max-[10rem]/disclosure-header:sr-only">
            ({ids.size})
          </span>
        }
      >
        Selection
      </DisclosurePanelTrigger>
      <DisclosurePanelContent>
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
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-2 border-t p-2">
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
            className="ms-auto"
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
      </DisclosurePanelContent>
    </DisclosurePanel>
  );
};
