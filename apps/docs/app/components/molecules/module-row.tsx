import { LockKeyhole, Square, SquareX, X } from "lucide-react";
import { useId, type ReactNode } from "react";
import { Checkbox } from "~/components/atoms/checkbox";
import { FieldDescription, FieldLegend } from "~/components/atoms/field";
import { TreeLabel, TreeRow } from "~/components/atoms/tree";

export const ModuleLegend = () => (
  <FieldLegend className="w-full">
    <span className="flex items-center gap-2 after:h-px after:flex-1 after:bg-border">
      Modules
    </span>
    <span className="mt-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs font-normal whitespace-nowrap text-muted-foreground">
      <span className="inline-flex items-center gap-1">
        <LockKeyhole aria-hidden="true" className="size-3" />
        Included automatically
      </span>
      <span className="inline-flex items-center gap-1">
        <Square aria-hidden="true" className="size-3" />
        Optional
      </span>
      <span className="inline-flex items-center gap-1">
        <SquareX aria-hidden="true" className="size-3" />
        Conflicts
      </span>
    </span>
  </FieldLegend>
);

export const ModuleRow = ({
  required,
  checked,
  disabled,
  onToggle,
  children,
  details,
  badge,
  reason,
  conflict = false,
}: {
  required: boolean;
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
  children: ReactNode;
  details?: ReactNode;
  badge?: ReactNode;
  reason?: string | undefined;
  conflict?: boolean;
}) => {
  const id = useId();
  const titleId = id + "-title";
  const badgeId = id + "-badge";
  const labelClassName = required || disabled ? undefined : "cursor-pointer";

  return (
    <>
      <TreeRow size="sm" data-module-row data-reveal-info>
        {required ? (
          <LockKeyhole
            aria-hidden="true"
            className="me-1 size-4 shrink-0 p-px text-muted-foreground"
          />
        ) : (
          <span className="relative me-1 inline-flex shrink-0">
            <Checkbox
              id={id}
              checked={checked}
              disabled={disabled}
              aria-labelledby={badge ? titleId + " " + badgeId : undefined}
              aria-describedby={reason ? id + "-reason" : undefined}
              onCheckedChange={onToggle}
            />
            {disabled && !checked && conflict && (
              <X
                aria-hidden="true"
                className="pointer-events-none absolute inset-0.5 size-3 text-muted-foreground"
              />
            )}
          </span>
        )}
        <span className="min-w-0">
          <TreeLabel
            render={required ? undefined : <label htmlFor={id} />}
            variant={required || disabled ? "muted" : undefined}
            className={labelClassName}
          >
            <span id={titleId}>{children}</span>
            {required && (
              <span className="sr-only"> (automatically included)</span>
            )}
          </TreeLabel>
          {badge && (
            <>
              {" "}
              {required ? (
                badge
              ) : (
                <label id={badgeId} htmlFor={id} className={labelClassName}>
                  {badge}
                </label>
              )}
            </>
          )}
          {details}
        </span>
      </TreeRow>
      {reason && (
        <div className="pb-1 pl-6">
          <FieldDescription id={id + "-reason"}>{reason}</FieldDescription>
        </div>
      )}
    </>
  );
};
