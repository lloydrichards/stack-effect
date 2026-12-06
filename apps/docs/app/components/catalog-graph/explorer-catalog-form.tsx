import { useRef, useState } from "react";
import { Button } from "~/components/atoms/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "~/components/atoms/sheet";
import { CatalogSourceForm } from "~/components/molecules/catalog-source-form";
import { useIsMobile } from "~/hooks/use-mobile";

export const ExplorerCatalogForm = ({
  onAdd,
}: {
  onAdd: (source: { name: string; url: string }) => string | undefined;
}) => {
  const mobile = useIsMobile();
  const [editor, setEditor] = useState<"inline" | "sheet">();
  const restoreOpener = useRef(false);

  const closeEditor = () => {
    restoreOpener.current = editor === (mobile ? "inline" : "sheet");
    setEditor(undefined);
  };

  const focusReplacementOpener = (opener: HTMLElement | null) => {
    if (!opener || !restoreOpener.current) return;

    restoreOpener.current = false;
    requestAnimationFrame(() => opener.focus());
  };

  // Keep the open form mounted when the viewport crosses the mobile breakpoint.
  if (editor === "sheet" || (mobile && editor !== "inline"))
    return (
      <Sheet
        open={editor === "sheet"}
        onOpenChange={(open) => (open ? setEditor("sheet") : closeEditor())}
      >
        <SheetTrigger
          ref={focusReplacementOpener}
          render={<Button variant="outline" size="sm" className="max-w-full" />}
        >
          <span className="whitespace-normal">Add catalog by URL</span>
        </SheetTrigger>
        <SheetContent side="bottom" className="max-h-dvh overflow-y-auto">
          <SheetHeader className="mr-12">
            <SheetTitle>Add catalog by URL</SheetTitle>
            <SheetDescription>
              Enter the catalog name and the URL of its registry JSON.
            </SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-5">
            <CatalogSourceForm
              urlLabel="Registry JSON URL"
              onAdd={(source) => {
                const issue = onAdd(source);

                if (!issue) closeEditor();

                return issue;
              }}
            />
          </div>
        </SheetContent>
      </Sheet>
    );

  return (
    <details
      className="text-sm"
      onToggle={({ currentTarget }) =>
        currentTarget.open ? setEditor("inline") : closeEditor()
      }
    >
      <summary
        ref={focusReplacementOpener}
        className="cursor-pointer rounded-sm py-1 font-medium focus-visible:outline-ring"
      >
        Add catalog by URL
      </summary>
      <div className="mt-1 sm:mt-2">
        <CatalogSourceForm
          onAdd={onAdd}
          density="compact"
          urlLabel="Registry JSON URL"
        />
      </div>
    </details>
  );
};
