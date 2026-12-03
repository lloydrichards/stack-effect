import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "~/lib/utils";

const codeSurfaceVariants = cva(
  "bg-code-block p-4 text-code-block-foreground",
  {
    variants: {
      variant: {
        default:
          "overflow-x-auto rounded-sm border border-code-block-border font-mono text-sm",
        pane: "overflow-auto font-terminal text-xs leading-6",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export const CodeSurface = ({
  className,
  variant,
  ...props
}: ComponentProps<"pre"> & VariantProps<typeof codeSurfaceVariants>) => (
  <pre
    data-slot="code-surface"
    className={cn(codeSurfaceVariants({ variant }), className)}
    {...props}
  />
);

export const CodeSurfaceHeader = ({
  className,
  ...props
}: ComponentProps<"div">) => (
  <div
    data-slot="code-surface-header"
    className={cn(
      "flex min-w-0 shrink-0 items-center gap-2 border-b bg-background px-3 py-2 font-mono text-xs [&>[data-icon=inline-start]]:size-6 [&>[data-icon=inline-start]]:shrink-0 [&>[data-icon=inline-start]]:text-primary",
      className,
    )}
    {...props}
  />
);
