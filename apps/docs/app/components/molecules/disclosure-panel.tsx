"use client";

import { ChevronDown } from "lucide-react";
import { type ReactNode, type Ref, useId } from "react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "~/components/ui/collapsible";
import { cn } from "~/lib/utils";

type DisclosurePanelProps = {
  readonly triggerRef?: Ref<HTMLButtonElement>;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly meta?: ReactNode;
  readonly actions?: ReactNode;
  readonly defaultOpen?: boolean;
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly keepMounted?: boolean;
  readonly children: ReactNode;
  readonly className?: string;
  readonly headingLevel?: "h1" | "h2" | "h3" | "h4";
};

export const DisclosurePanel = ({
  triggerRef,
  title,
  description,
  meta,
  actions,
  defaultOpen = false,
  open,
  onOpenChange,
  keepMounted = false,
  children,
  className,
  headingLevel: Heading = "h2",
}: DisclosurePanelProps) => {
  const titleId = useId();

  return (
    <section
      className={cn(
        "overflow-hidden rounded-md border bg-card text-card-foreground",
        className,
      )}
      aria-labelledby={titleId}
    >
      <Collapsible
        defaultOpen={defaultOpen}
        {...(open === undefined ? {} : { open })}
        {...(onOpenChange ? { onOpenChange } : {})}
      >
        <header className="flex min-h-12 items-center">
          <Heading
            className="m-0 flex min-w-0 flex-1"
            aria-labelledby={titleId}
          >
            <CollapsibleTrigger
              ref={triggerRef ?? null}
              className="group flex min-h-12 min-w-0 flex-1 items-center justify-between gap-3 px-4 py-2 text-left hover:bg-muted/30 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none md:px-5"
            >
              <span
                id={titleId}
                className="shrink-0 font-heading text-base font-semibold"
              >
                {title}
              </span>
              {description ? (
                <span className="sr-only">{description}</span>
              ) : null}
              <span className="flex min-w-0 items-center justify-end gap-2">
                {meta}
                <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-data-panel-open:rotate-180" />
              </span>
            </CollapsibleTrigger>
          </Heading>
          {actions ? (
            <div className="flex shrink-0 items-center pr-2">{actions}</div>
          ) : null}
        </header>
        <CollapsibleContent keepMounted={keepMounted}>
          <div className="border-t">{children}</div>
        </CollapsibleContent>
      </Collapsible>
    </section>
  );
};
