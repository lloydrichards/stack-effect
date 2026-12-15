import { useRef, type ComponentProps, type Ref, type RefObject } from "react";
import { Button } from "~/components/atoms/button";
import {
  DisclosurePanel,
  DisclosurePanelContent,
  DisclosurePanelTrigger,
} from "~/components/atoms/disclosure-panel";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "~/components/atoms/popover";
import { Toggle } from "~/components/atoms/toggle";
import { catalogColorName } from "~/components/catalog-graph/catalog-colors";
import { CatalogSwatch } from "~/components/catalog-graph/catalog-marks";
import { CatalogCard } from "~/components/molecules/catalog-card";
import { ExplorerCatalogForm } from "./catalog-canvas-panel/explorer-catalog-form";

type CatalogCanvasSource = {
  name: string;
  url: string;
  enabled: boolean;
  awaitingApproval?: boolean | undefined;
};

const catalogTitles = new Map([
  ["official", "Official"],
  ["labs", "Labs"],
  ["author", "Author"],
  ["greeting", "Greeting"],
]);

const catalogTitle = (name: string) => catalogTitles.get(name) ?? name;

const ReviewCatalogSource = ({
  name,
  url,
  enable,
  checkbox,
}: {
  name: string;
  url: string;
  enable: () => void;
  checkbox: RefObject<HTMLElement | null>;
}) => (
  <Popover>
    <PopoverTrigger
      aria-label={`Review source for ${name}`}
      render={<Button variant="outline" size="sm" className="max-w-full" />}
    >
      <span className="whitespace-normal">Review source</span>
    </PopoverTrigger>
    <PopoverContent
      align="start"
      finalFocus={() =>
        checkbox.current?.getAttribute("aria-disabled") === "true"
          ? true
          : checkbox.current
      }
    >
      <PopoverHeader>
        <PopoverTitle className="wrap-anywhere">{name} registry</PopoverTitle>
        <PopoverDescription>
          Enabling this catalog sends a request to the registry URL.
        </PopoverDescription>
      </PopoverHeader>
      <p className="wrap-anywhere font-mono text-xs">{url}</p>
      <Button size="sm" onClick={enable}>
        Enable catalog
      </Button>
    </PopoverContent>
  </Popover>
);

const CatalogChoice = ({
  row,
  index,
  highlighted,
  toggle,
  highlight,
}: {
  row: CatalogCanvasSource;
  index: number;
  highlighted: boolean;
  toggle: (enabled: boolean) => void;
  highlight: () => void;
}) => {
  const name = catalogTitle(row.name);
  const { url } = row;
  const checkbox = useRef<HTMLElement>(null);

  return (
    <CatalogCard
      name={name}
      url={row.awaitingApproval ? undefined : url}
      selection={{
        checked: row.enabled,
        disabled: row.awaitingApproval,
        onCheckedChange: toggle,
        ref: checkbox,
      }}
    >
      {row.awaitingApproval ? (
        <ReviewCatalogSource
          name={name}
          url={url}
          checkbox={checkbox}
          enable={() => toggle(true)}
        />
      ) : (
        <Toggle
          variant="outline"
          size="icon-sm"
          className="shrink-0"
          aria-label={`Highlight ${name}`}
          aria-description={catalogColorName(index)}
          title={`${name} · ${catalogColorName(index)}`}
          pressed={highlighted}
          disabled={!row.enabled}
          onPressedChange={highlight}
        >
          <CatalogSwatch index={index} outlined={highlighted} />
        </Toggle>
      )}
    </CatalogCard>
  );
};

/** Displays catalog sources and sends source actions to the Explorer route. */
export const CatalogCanvasPanel = ({
  open,
  onOpenChange,
  triggerRef,
  rows,
  counts,
  highlighted,
  onHighlight,
  onToggle,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  triggerRef?: Ref<HTMLButtonElement>;
  rows: ReadonlyArray<CatalogCanvasSource>;
  counts: { targets: number; modules: number } | undefined;
  highlighted: string | undefined;
  onHighlight: (name: string) => void;
  onToggle: (name: string, enabled: boolean) => void;
  onAdd: ComponentProps<typeof ExplorerCatalogForm>["onAdd"];
}) => (
  <DisclosurePanel open={open} onOpenChange={onOpenChange}>
    <DisclosurePanelTrigger ref={triggerRef} headingLevel="h1">
      Explorer
    </DisclosurePanelTrigger>
    <DisclosurePanelContent keepMounted>
      <div className="p-3 text-sm sm:p-4 dark:bg-background">
        <fieldset className="grid min-w-0 grid-cols-1 gap-2">
          <legend className="mb-1 w-full">
            <span className="flex flex-wrap items-baseline justify-between gap-x-2">
              <span className="text-sm font-semibold">Catalogs</span>
              <span className="font-mono text-xs text-muted-foreground">
                {counts && (
                  <>
                    {counts.targets}{" "}
                    {counts.targets === 1 ? "target" : "targets"} ·{" "}
                    {counts.modules}{" "}
                    {counts.modules === 1 ? "module" : "modules"}
                  </>
                )}
              </span>
            </span>
          </legend>
          {rows.some(({ awaitingApproval }) => awaitingApproval) && (
            <p role="status" className="text-xs text-muted-foreground">
              Review the custom sources from this link before enabling them.
            </p>
          )}
          {rows.map((row, index) => (
            <CatalogChoice
              key={row.name}
              row={row}
              index={index}
              highlighted={highlighted === row.name}
              toggle={(enabled) => onToggle(row.name, enabled)}
              highlight={() => onHighlight(row.name)}
            />
          ))}
          <ExplorerCatalogForm onAdd={onAdd} />
        </fieldset>
      </div>
    </DisclosurePanelContent>
  </DisclosurePanel>
);
