"use client";

import { AnsiHtml } from "fancy-ansi/react";
import { cn } from "~/lib/utils";

export type AnsiTerminalProps = {
  input: string;
  title?: string;
  className?: string;
};

export const AnsiTerminal = ({
  input,
  title,
  className,
}: AnsiTerminalProps) => (
  <div
    dir="ltr"
    className={cn(
      "my-6 overflow-hidden rounded-md border border-code-block-border bg-code-block",
      className,
    )}
  >
    {/* Title bar */}
    <div className="flex items-center gap-2 bg-code-block px-3 py-2 border-b border-code-block-border">
      <div className="flex gap-1.5">
        <span className="size-2.5 rounded-full bg-destructive/70" />
        <span className="size-2.5 rounded-full bg-warning/70" />
        <span className="size-2.5 rounded-full bg-success/70" />
      </div>
      {title && (
        <span className="ml-2 font-heading text-xs text-muted-foreground">
          {title}
        </span>
      )}
    </div>
    {/* Terminal body */}
    <pre
      className="font-terminal overflow-x-auto bg-code-block p-3 text-xs leading-[1.25] text-code-block-foreground sm:p-4 sm:text-sm sm:leading-[1.2]"
      tabIndex={0}
      aria-label={title ? `${title} output` : "Terminal output"}
    >
      <AnsiHtml text={input} />
    </pre>
    <p className="border-t border-code-block-border px-3 py-2 text-xs text-muted-foreground sm:hidden">
      Swipe horizontally to inspect long lines.
    </p>
  </div>
);
