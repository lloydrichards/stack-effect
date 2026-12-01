"use client";

import { Check, Copy } from "lucide-react";
import { useCallback } from "react";
import { Button } from "~/components/ui/button";
import { useCopyToClipboard } from "~/hooks/use-copy-to-clipboard";
import { cn } from "~/lib/utils";

type CopyButtonProps = {
  getValue: () => string;
  className?: string;
};

export const CopyButton = ({ getValue, className }: CopyButtonProps) => {
  const { status, copy } = useCopyToClipboard();

  const handleCopy = useCallback(async () => {
    await copy(getValue());
  }, [copy, getValue]);

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={handleCopy}
      className={cn(
        "absolute top-1.5 right-1.5 bg-code-block text-code-block-foreground/50 hover:text-code-block-foreground sm:top-3 sm:right-3 sm:size-8 sm:bg-transparent",
        className,
      )}
      aria-label={
        status === "copied"
          ? "Code copied"
          : status === "error"
            ? "Copy failed; select the code manually"
            : "Copy code"
      }
    >
      {status === "copied" ? (
        <Check className="size-3.5" />
      ) : (
        <Copy className="size-3.5" />
      )}
      {status === "error" ? (
        <span
          role="status"
          className="absolute top-full right-0 mt-1 w-max max-w-40 rounded-sm bg-destructive px-2 py-1 text-right text-xs leading-tight text-destructive-foreground shadow-sm"
        >
          Couldn’t copy. Select manually.
        </span>
      ) : null}
    </Button>
  );
};
