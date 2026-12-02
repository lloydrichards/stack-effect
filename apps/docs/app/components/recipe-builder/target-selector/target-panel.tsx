import { ChevronDown, CornerDownRight } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { cn } from "~/lib/utils";

export const TargetPanel = ({
  id,
  kind,
  title,
  displayName,
  usesDefaultName = false,
  selectedDirectly = false,
  path,
  origin,
  nameError,
  expanded,
  triggerRef,
  onToggle,
  action,
  children,
}: {
  readonly id: string;
  readonly kind: string;
  readonly title: string;
  readonly displayName: string;
  readonly usesDefaultName?: boolean;
  readonly selectedDirectly?: boolean;
  readonly path: string | undefined;
  readonly origin?: string | undefined;
  readonly nameError?: string | undefined;
  readonly expanded: boolean;
  readonly triggerRef?: Ref<HTMLButtonElement>;
  readonly onToggle: () => void;
  readonly action?: ReactNode;
  readonly children?: ReactNode;
}) => {
  const pathId = `target-path-${id}`;
  const errorId = `target-error-${id}`;
  const originId = `target-origin-${id}`;

  return (
    <li>
      <div className="relative flex min-h-14 w-full items-center justify-between gap-4 py-3">
        <span className="flex min-w-0 flex-col gap-1 text-left">
          <span className="break-all font-heading text-base font-semibold">
            {displayName}
            {usesDefaultName && " (default)"}
          </span>
          <span className="break-words text-xs text-muted-foreground">
            {title}
            {selectedDirectly && " · Selected directly"}
          </span>
          <code id={pathId} className="break-all text-xs text-muted-foreground">
            {path}
          </code>
          {origin && (
            <span
              id={originId}
              className="flex items-baseline gap-1.5 text-xs text-muted-foreground"
            >
              <CornerDownRight
                aria-hidden="true"
                className="size-3 shrink-0 self-start text-primary"
              />
              {origin}
            </span>
          )}
          {nameError && (
            <span id={errorId} className="text-xs text-destructive">
              {nameError}
            </span>
          )}
        </span>
        <button
          ref={triggerRef}
          type="button"
          aria-expanded={expanded}
          aria-describedby={[pathId, origin && originId, nameError && errorId]
            .filter(Boolean)
            .join(" ")}
          aria-label={`Configure modules for ${displayName}, ${kind}`}
          onClick={onToggle}
          className="flex shrink-0 items-center gap-1 text-xs text-primary after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ring"
        >
          Modules
          <ChevronDown className={cn("size-4", expanded && "rotate-180")} />
        </button>
      </div>
      {action}
      {expanded && (
        <div className="mb-4 border-l-2 border-primary/40 pl-4">{children}</div>
      )}
    </li>
  );
};
