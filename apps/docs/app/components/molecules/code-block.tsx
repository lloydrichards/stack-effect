"use client";

import { useCallback, useRef } from "react";
import { CopyButton } from "~/components/ui/copy-button";
import { cn } from "~/lib/utils";

type CodeBlockProps = {
  children: React.ReactNode;
} & React.HTMLAttributes<HTMLPreElement>;

export const CodeBlock = ({
  className,
  children,
  ...props
}: CodeBlockProps) => {
  const preRef = useRef<HTMLPreElement>(null);

  const getValue = useCallback(() => {
    if (!preRef.current) return "";
    return preRef.current.textContent ?? "";
  }, []);

  return (
    <div className="group relative mb-4">
      <pre
        ref={preRef}
        className={cn(
          "bg-code-block text-code-block-foreground border border-code-block-border overflow-x-auto rounded-sm p-4 font-mono text-sm",
          className,
        )}
        {...props}
      >
        {children}
      </pre>
      <CopyButton
        getValue={getValue}
        className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
      />
    </div>
  );
};
