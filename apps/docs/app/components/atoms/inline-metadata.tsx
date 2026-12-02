import type { ComponentProps } from "react";
import { cn } from "~/lib/utils";

export const InlineMetadata = ({
  className,
  ...props
}: ComponentProps<"span">) => (
  <span
    data-slot="inline-metadata"
    className={cn(
      "inline-flex min-w-0 items-center gap-2 font-mono text-xs whitespace-nowrap text-muted-foreground [&>[data-icon=inline-start]]:size-4 [&>[data-icon=inline-start]]:shrink-0 [&>[data-icon=inline-start]]:text-primary",
      className,
    )}
    {...props}
  />
);
