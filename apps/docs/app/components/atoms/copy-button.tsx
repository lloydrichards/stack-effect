"use client";

import { Check, Copy } from "lucide-react";
import { useCallback } from "react";
import { Button } from "~/components/atoms/button";
import { useCopyToClipboard } from "~/hooks/use-copy-to-clipboard";
import { cn } from "~/lib/utils";

type CopyButtonProps = {
  getValue: () => string;
  /** Use an inline text button when the copy action has a place in a toolbar. */
  label?: string;
  /** `hover` hides the button on sm+ until its `group` parent is hovered or focused. */
  reveal?: "always" | "hover";
  className?: string;
};

export const CopyButton = ({
  getValue,
  label,
  reveal = "hover",
  className,
}: CopyButtonProps) => {
  const { status, copy } = useCopyToClipboard();

  const handleCopy = useCallback(() => {
    copy(getValue()).catch(reportError);
  }, [copy, getValue]);

  return (
    <Button
      variant="ghost"
      size={label ? "sm" : "icon"}
      onClick={handleCopy}
      className={cn(
        label
          ? "relative"
          : "absolute top-1.5 right-1.5 bg-code-block text-code-block-foreground/50 hover:text-code-block-foreground sm:top-3 sm:right-3 sm:size-8 sm:bg-transparent",
        !label &&
          reveal === "hover" &&
          "sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100",
        className,
      )}
      aria-label={
        status === "copied"
          ? label
            ? `${label} (copied)`
            : "Code copied"
          : status === "error"
            ? "Copy failed; select the code manually"
            : (label ?? "Copy code")
      }
    >
      {status === "copied" ? (
        <Check className="size-3.5" />
      ) : (
        <Copy className="size-3.5" />
      )}
      {label}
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
