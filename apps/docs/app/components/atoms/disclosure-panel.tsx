"use client";

import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronDown } from "lucide-react";
import {
  createContext,
  type ComponentProps,
  type ReactNode,
  useContext,
  useId,
} from "react";
import { cn } from "~/lib/utils";

type DisclosurePanelVariant = "card" | "flush";

const DisclosurePanelContext = createContext<{
  titleId?: string;
  variant: DisclosurePanelVariant;
}>({ variant: "card" });

type DisclosurePanelProps = Pick<
  Collapsible.Root.Props,
  "children" | "defaultOpen" | "open" | "onOpenChange"
> & {
  readonly className?: string;
  readonly variant?: DisclosurePanelVariant;
};

const DisclosurePanel = ({
  className,
  variant = "card",
  ...props
}: DisclosurePanelProps) => {
  const titleId = useId();

  return (
    <section
      className={cn(
        "overflow-hidden text-card-foreground",
        variant === "card" && "rounded-md border bg-card",
        className,
      )}
      aria-labelledby={titleId}
    >
      <DisclosurePanelContext value={{ titleId, variant }}>
        <Collapsible.Root data-slot="collapsible" {...props} />
      </DisclosurePanelContext>
    </section>
  );
};

type DisclosurePanelTriggerProps = Collapsible.Trigger.Props & {
  readonly density?: "default" | "compact";
  readonly description?: ReactNode;
  readonly meta?: ReactNode;
  readonly headingLevel?: "h1" | "h2" | "h3" | "h4";
};

const DisclosurePanelTrigger = ({
  children,
  description,
  density = "default",
  meta,
  className,
  headingLevel: Heading = "h2",
  ...props
}: DisclosurePanelTriggerProps) => {
  const { titleId, variant } = useContext(DisclosurePanelContext);
  const compact = density === "compact";

  return (
    <header
      data-density={density}
      className={cn(
        "group/disclosure-header flex items-center",
        compact ? "min-h-10" : "min-h-12",
      )}
    >
      <Heading className="m-0 flex min-w-0 flex-1" aria-labelledby={titleId}>
        <Collapsible.Trigger
          data-slot="collapsible-trigger"
          className={cn(
            "group flex min-w-0 flex-1 items-center justify-between gap-3 py-2 text-left hover:bg-muted/30 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
            compact ? "min-h-10 px-3" : "min-h-12 px-4 md:px-5",
            variant === "flush" && !compact && "max-sm:gap-0.5 max-sm:px-2",
            className,
          )}
          {...props}
        >
          <span
            id={titleId}
            className={cn(
              "shrink-0",
              compact
                ? "text-xs font-medium"
                : "font-heading text-base font-semibold",
            )}
          >
            {children}
          </span>
          {description ? <span className="sr-only">{description}</span> : null}
          <span
            className={cn(
              "flex min-w-0 items-center gap-2",
              compact ? "flex-1" : "justify-end",
            )}
          >
            {meta}
            <ChevronDown
              className={cn(
                "size-4 shrink-0 text-muted-foreground transition-transform group-data-panel-open:rotate-180",
                compact && "ms-auto",
              )}
            />
          </span>
        </Collapsible.Trigger>
      </Heading>
    </header>
  );
};

const DisclosurePanelMeta = ({
  className,
  ...props
}: ComponentProps<"span">) => (
  <span
    data-slot="disclosure-panel-meta"
    className={cn(
      "min-w-0 truncate font-mono text-xs text-muted-foreground",
      "group-data-[density=compact]/disclosure-header:font-sans group-data-[density=compact]/disclosure-header:whitespace-normal",
      className,
    )}
    {...props}
  />
);

const DisclosurePanelContent = ({
  children,
  ...props
}: Collapsible.Panel.Props) => (
  <Collapsible.Panel data-slot="collapsible-content" {...props}>
    <div className="border-t">{children}</div>
  </Collapsible.Panel>
);

export {
  DisclosurePanel,
  DisclosurePanelContent,
  DisclosurePanelMeta,
  DisclosurePanelTrigger,
};
