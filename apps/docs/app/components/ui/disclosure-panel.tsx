"use client";

import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronDown } from "lucide-react";
import { createContext, type ReactNode, useContext, useId } from "react";
import { cn } from "~/lib/utils";

const DisclosurePanelTitleId = createContext<string | undefined>(undefined);

type DisclosurePanelProps = Pick<
  Collapsible.Root.Props,
  "children" | "defaultOpen" | "open" | "onOpenChange"
> & {
  readonly className?: string;
};

const DisclosurePanel = ({ className, ...props }: DisclosurePanelProps) => {
  const titleId = useId();

  return (
    <section
      className={cn(
        "overflow-hidden rounded-md border bg-card text-card-foreground",
        className,
      )}
      aria-labelledby={titleId}
    >
      <DisclosurePanelTitleId value={titleId}>
        <Collapsible.Root data-slot="collapsible" {...props} />
      </DisclosurePanelTitleId>
    </section>
  );
};

type DisclosurePanelTriggerProps = Collapsible.Trigger.Props & {
  readonly description?: ReactNode;
  readonly meta?: ReactNode;
  readonly headingLevel?: "h1" | "h2" | "h3" | "h4";
};

const DisclosurePanelTrigger = ({
  children,
  description,
  meta,
  className,
  headingLevel: Heading = "h2",
  ...props
}: DisclosurePanelTriggerProps) => {
  const titleId = useContext(DisclosurePanelTitleId);

  return (
    <header className="flex min-h-12 items-center">
      <Heading className="m-0 flex min-w-0 flex-1" aria-labelledby={titleId}>
        <Collapsible.Trigger
          data-slot="collapsible-trigger"
          className={cn(
            "group flex min-h-12 min-w-0 flex-1 items-center justify-between gap-3 px-4 py-2 text-left hover:bg-muted/30 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none md:px-5",
            className,
          )}
          {...props}
        >
          <span
            id={titleId}
            className="shrink-0 font-heading text-base font-semibold"
          >
            {children}
          </span>
          {description ? <span className="sr-only">{description}</span> : null}
          <span className="flex min-w-0 items-center justify-end gap-2">
            {meta}
            <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-data-panel-open:rotate-180" />
          </span>
        </Collapsible.Trigger>
      </Heading>
    </header>
  );
};

const DisclosurePanelContent = ({
  children,
  ...props
}: Collapsible.Panel.Props) => (
  <Collapsible.Panel data-slot="collapsible-content" {...props}>
    <div className="border-t">{children}</div>
  </Collapsible.Panel>
);

export { DisclosurePanel, DisclosurePanelContent, DisclosurePanelTrigger };
