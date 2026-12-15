import { LockKeyhole } from "lucide-react";
import type { SelectionRoute } from "~/components/catalog-graph/selection-projection";
import { SelectionTree } from "~/components/molecules/selection-tree";
import { ExampleLink } from "./example-link";

type Selection = {
  routes: ReadonlyArray<SelectionRoute>;
  selected: ReadonlyArray<string>;
  required: ReadonlyArray<string>;
};

/** Display the same selection and automatic requirements as the linked Explorer. */
export const ExplorerSelection = ({
  tree,
  href,
}: {
  tree: Selection;
  href: string;
}) => {
  const selected = new Set(tree.selected);

  return (
    <div className="mt-5 overflow-hidden rounded-md first:mt-0 border bg-card text-card-foreground">
      <div className="p-3 @md:p-4">
        <SelectionTree
          routes={tree.routes}
          required={new Set(tree.required)}
          selected={selected}
          renderAside={({ source }) =>
            source && (
              <span className="ms-auto shrink-0 text-xs text-muted-foreground">
                {source}
              </span>
            )
          }
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-background p-2 @md:ps-4">
        {tree.required.length > selected.size && (
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <LockKeyhole aria-hidden className="size-3.5" />
            Required
          </span>
        )}
        <ExampleLink href={href} destination="Explorer" />
      </div>
    </div>
  );
};
