import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "~/lib/utils";

const inlineMetadataVariants = cva(
  "inline-flex min-w-0 text-xs text-muted-foreground [&>[data-icon=inline-start]]:shrink-0 [&>[data-icon=inline-start]]:text-primary",
  {
    variants: {
      variant: {
        default:
          "items-center gap-2 font-mono whitespace-nowrap [&>[data-icon=inline-start]]:size-4",
        text: "items-baseline gap-1.5 font-sans wrap-anywhere [&>[data-icon=inline-start]]:size-3 [&>[data-icon=inline-start]]:self-start",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export const InlineMetadata = ({
  className,
  variant,
  ...props
}: ComponentProps<"span"> & VariantProps<typeof inlineMetadataVariants>) => (
  <span
    data-slot="inline-metadata"
    className={cn(inlineMetadataVariants({ variant }), className)}
    {...props}
  />
);
