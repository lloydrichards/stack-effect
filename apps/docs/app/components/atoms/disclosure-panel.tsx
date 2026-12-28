"use client";

import { Collapsible } from "@base-ui/react/collapsible";
import { cva, type VariantProps } from "class-variance-authority";
import { Predicate } from "effect";
import { ChevronDown } from "lucide-react";
import {
  createContext,
  type ComponentProps,
  type ReactNode,
  useContext,
  useId,
  useMemo,
} from "react";
import { cn } from "~/lib/utils";

const disclosurePanelVariants = cva("overflow-hidden text-card-foreground", {
  variants: {
    variant: {
      card: "rounded-md border bg-card",
      flush: "",
    },
  },
  defaultVariants: { variant: "card" },
});

const DisclosurePanelContext = createContext<
  VariantProps<typeof disclosurePanelVariants> & { titleId?: string }
>({});

type DisclosurePanelProps = Pick<
  Collapsible.Root.Props,
  "children" | "defaultOpen" | "open" | "onOpenChange"
> &
  VariantProps<typeof disclosurePanelVariants> & {
    readonly className?: string;
  };

const DisclosurePanel = ({
  className,
  variant,
  ...props
}: DisclosurePanelProps) => {
  const titleId = useId();
  const context = useMemo(() => ({ titleId, variant }), [titleId, variant]);

  return (
    <section
      className={disclosurePanelVariants({ variant, className })}
      aria-labelledby={titleId}
    >
      <DisclosurePanelContext value={context}>
        <Collapsible.Root data-slot="collapsible" {...props} />
      </DisclosurePanelContext>
    </section>
  );
};

const disclosurePanelTriggerVariants = cva(
  "group flex min-w-0 flex-1 items-center justify-between gap-3 py-2 text-left hover:bg-muted/30 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
  {
    variants: {
      density: {
        default:
          "min-h-12 px-4 md:px-5 @max-[11rem]/disclosure-header:gap-1 @max-[11rem]/disclosure-header:px-2 data-[variant=flush]:max-sm:gap-0.5 data-[variant=flush]:max-sm:px-2",
        compact: "min-h-10 px-3",
      },
    },
    defaultVariants: { density: "default" },
  },
);

type DisclosurePanelTriggerProps = Collapsible.Trigger.Props &
  VariantProps<typeof disclosurePanelTriggerVariants> & {
    readonly description?: ReactNode;
    readonly meta?: ReactNode;
    readonly metaLayout?: "inline" | "stack-when-narrow";
    readonly headingLevel?: "h1" | "h2" | "h3" | "h4";
  };

const DisclosurePanelTrigger = ({
  children,
  description,
  density = "default",
  meta,
  metaLayout = "inline",
  className,
  headingLevel: Heading = "h2",
  ...props
}: DisclosurePanelTriggerProps) => {
  const { titleId, variant } = useContext(DisclosurePanelContext);

  const stackMeta =
    metaLayout === "stack-when-narrow" && Predicate.isNotNullish(meta);

  return (
    <header
      data-density={density}
      className="@container/disclosure-header group/disclosure-header flex min-h-12 items-center data-[density=compact]:min-h-10"
    >
      <Heading className="m-0 flex min-w-0 flex-1" aria-labelledby={titleId}>
        <Collapsible.Trigger
          data-slot="collapsible-trigger"
          data-variant={variant}
          className={cn(
            disclosurePanelTriggerVariants({ density }),
            stackMeta &&
              "@max-xs/disclosure-header:grid @max-xs/disclosure-header:grid-cols-[minmax(0,1fr)_auto] @max-xs/disclosure-header:gap-y-0.5",
            className,
          )}
          {...props}
        >
          <span
            id={titleId}
            className={cn(
              "shrink-0 text-xs font-medium group-data-[density=default]/disclosure-header:font-heading group-data-[density=default]/disclosure-header:text-base group-data-[density=default]/disclosure-header:font-semibold",
              stackMeta &&
                "@max-xs/disclosure-header:col-start-1 @max-xs/disclosure-header:row-start-1 @max-xs/disclosure-header:wrap-anywhere",
            )}
          >
            {children}
          </span>
          {description ? <span className="sr-only">{description}</span> : null}
          <span
            className={cn(
              "flex min-w-0 items-center gap-2 group-data-[density=compact]/disclosure-header:flex-1 group-data-[density=default]/disclosure-header:justify-end",
              stackMeta &&
                "@max-xs/disclosure-header:contents @max-xs/disclosure-header:[&>[data-slot=disclosure-panel-meta]]:col-start-1 @max-xs/disclosure-header:[&>[data-slot=disclosure-panel-meta]]:row-start-2",
            )}
          >
            {meta}
            <ChevronDown
              className={cn(
                "size-4 shrink-0 text-muted-foreground transition-transform group-data-[density=compact]/disclosure-header:ms-auto group-data-panel-open:rotate-180",
                stackMeta &&
                  "@max-xs/disclosure-header:col-start-2 @max-xs/disclosure-header:row-span-2 @max-xs/disclosure-header:row-start-1",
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

const DisclosureSummary = ({
  className,
  ...props
}: ComponentProps<"summary">) => (
  <summary
    className={cn(
      "w-fit cursor-pointer py-2 text-xs font-medium text-muted-foreground",
      className,
    )}
    {...props}
  />
);

export {
  DisclosurePanel,
  DisclosurePanelContent,
  DisclosurePanelMeta,
  DisclosurePanelTrigger,
  DisclosureSummary,
};
