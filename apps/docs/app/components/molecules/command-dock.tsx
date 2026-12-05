"use client";

import { Check, Clipboard, Share2 } from "lucide-react";
import { type ReactNode, useEffect, useId } from "react";
import { Button } from "~/components/atoms/button";
import { useCopyToClipboard } from "~/hooks/use-copy-to-clipboard";
import { cn } from "~/lib/utils";

type CommandDockProps = {
  readonly command: string;
  readonly summary: ReactNode;
  readonly notice?: string | undefined;
  readonly disabled?: boolean;
  readonly shareUrl?: string;
  readonly sticky?: boolean;
  readonly onCopySuccess?: () => void;
  readonly onShareSuccess?: () => void;
};

export const CommandDock = ({
  command,
  summary,
  notice,
  disabled = false,
  shareUrl,
  sticky = true,
  onCopySuccess,
  onShareSuccess,
}: CommandDockProps) => {
  const { status, copy, reset } = useCopyToClipboard();

  const {
    status: shareStatus,
    copy: copyShareUrl,
    reset: resetShareStatus,
  } = useCopyToClipboard();

  const titleId = useId();

  useEffect(() => {
    reset();
    resetShareStatus();
  }, [command, reset, resetShareStatus, shareUrl]);

  const copyLabel =
    status === "copied"
      ? "Copied"
      : status === "error"
        ? "Try copying again"
        : "Copy command";

  const statusMessage =
    status === "copied"
      ? "Command copied."
      : status === "error"
        ? "Could not access the clipboard. Select the command and copy it manually."
        : "";

  const copyCommand = async () => {
    if (await copy(command)) onCopySuccess?.();
  };

  const shareRecipe = async () => {
    if (
      shareUrl &&
      (await copyShareUrl(new URL(shareUrl, window.location.origin).toString()))
    ) {
      onShareSuccess?.();
    }
  };

  const activeStatus = shareStatus === "idle" ? status : shareStatus;

  const activeStatusMessage =
    shareStatus === "copied"
      ? "Recipe link copied."
      : shareStatus === "error"
        ? "Could not access the clipboard. Copy the URL from your browser instead."
        : statusMessage;

  return (
    <aside
      className={cn(
        "grid gap-0 rounded-md border bg-background/95 p-2 shadow-md backdrop-blur-sm sm:gap-1.5 sm:px-3 sm:py-2 dark:shadow-none",
        sticky &&
          "fixed right-2 bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-2 z-20 mx-auto max-w-384 sm:right-4 sm:bottom-4 sm:left-4",
      )}
      aria-labelledby={titleId}
    >
      <h2 id={titleId} className="sr-only">
        CLI command
      </h2>
      <div className="hidden min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 sm:flex">
        <span
          className="font-heading text-sm font-semibold tracking-tight"
          aria-hidden="true"
        >
          CLI command
        </span>
        <div className="text-xs text-muted-foreground">{summary}</div>
      </div>
      <div className="sr-only sm:hidden">{summary}</div>
      <p
        className={cn(
          "text-xs text-muted-foreground",
          notice ? "mb-1 sm:mb-0" : "sr-only",
        )}
        role="status"
      >
        {notice}
      </p>

      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-2 sm:gap-3">
        <div className="min-w-0">
          <code
            className={cn(
              "flex h-11 min-w-0 items-center overscroll-x-contain overflow-x-auto whitespace-nowrap rounded-sm border border-code-border px-3 font-terminal text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              disabled
                ? "bg-muted text-muted-foreground"
                : "bg-code text-code-foreground",
            )}
            // A labelled region keeps the scrollable command focusable without its label replacing the command text.
            role="region"
            tabIndex={0}
            aria-label="Command to run locally"
          >
            {command}
          </code>
          <p
            className={cn(
              "mt-1.5 hidden min-h-4 text-xs sm:block",
              activeStatus === "copied" && "text-muted-foreground",
              activeStatus === "error" && "text-destructive",
              activeStatus === "idle" && "sm:hidden",
            )}
            aria-hidden="true"
          >
            {activeStatusMessage}
          </p>
          <p className="sr-only" aria-live="polite" aria-atomic="true">
            {activeStatusMessage}
          </p>
        </div>
        <div className="flex gap-2">
          {shareUrl ? (
            <Button
              variant="outline"
              size="icon-responsive"
              className="text-center"
              type="button"
              aria-label={shareStatus === "copied" ? "Copied" : "Share recipe"}
              onClick={() => void shareRecipe().catch(reportError)}
              disabled={disabled}
            >
              {shareStatus === "copied" ? (
                <Check data-icon="inline-start" />
              ) : (
                <Share2 data-icon="inline-start" />
              )}
              <span className="hidden sm:inline">
                {shareStatus === "copied" ? "Copied" : "Share"}
              </span>
              <span className="sr-only sm:hidden">Share recipe</span>
            </Button>
          ) : null}
          <Button
            size="icon-responsive"
            className="text-center"
            type="button"
            aria-label={copyLabel}
            onClick={() => void copyCommand().catch(reportError)}
            disabled={disabled}
          >
            {status === "copied" ? (
              <Check data-icon="inline-start" />
            ) : (
              <Clipboard data-icon="inline-start" />
            )}
            <span className="hidden sm:inline">{copyLabel}</span>
            <span className="sr-only sm:hidden">{copyLabel}</span>
          </Button>
        </div>
      </div>
    </aside>
  );
};
