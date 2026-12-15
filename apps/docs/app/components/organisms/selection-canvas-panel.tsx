import { X } from "lucide-react";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { Button } from "~/components/atoms/button";
import {
  DisclosurePanel,
  DisclosurePanelContent,
  DisclosurePanelTrigger,
} from "~/components/atoms/disclosure-panel";
import type { GraphData, GraphLink } from "~/components/catalog-graph/data";
import { projectSelection } from "~/components/catalog-graph/selection-projection";
import { SelectionTree } from "~/components/molecules/selection-tree";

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

  const selection = useMemo(
    () => projectSelection(graph, ids, pathLinks),
    [graph, ids, pathLinks],
  );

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
        <div ref={diagram} className="min-h-0 overflow-auto p-2">
          {ids.size === 0 ? (
            <p className="px-2 py-1 text-sm text-muted-foreground">
              No targets or modules selected.
            </p>
          ) : (
            <SelectionTree
              {...selection}
              selected={ids}
              rowProps={(id) => ({
                "data-hovered": hovered === id,
                tabIndex: ids.has(id) ? undefined : 0,
                onPointerEnter: (event) => {
                  if (event.pointerType !== "touch") inspect(id);
                },
                onPointerLeave: () => inspect(undefined),
                onFocus: () => focusNode(id),
                onBlur: (event) => {
                  if (!event.currentTarget.contains(event.relatedTarget))
                    focusNode(undefined);
                },
                onClick: (event) => {
                  if (
                    event.nativeEvent instanceof PointerEvent &&
                    event.nativeEvent.pointerType === "touch" &&
                    !(
                      event.target instanceof Element &&
                      event.target.closest("button")
                    )
                  ) {
                    inspect(id);
                  }
                },
              })}
              renderAside={({ id, title }) =>
                ids.has(id) && (
                  <Button
                    type="button"
                    variant="ghost-destructive"
                    size="icon-compact"
                    aria-label={`Remove ${title}`}
                    onClick={(event) => {
                      if (event.detail === 0) {
                        const destination =
                          ids.size > 1 || reset
                            ? selectionTrigger
                            : catalogTrigger;

                        destination.current?.focus();
                      }

                      remove(id);
                    }}
                  >
                    <X aria-hidden="true" />
                  </Button>
                )
              }
            />
          )}
        </div>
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
