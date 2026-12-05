import { LockKeyhole, Square, SquareX, X } from "lucide-react";
import { useId, type ReactNode } from "react";
import { Checkbox } from "~/components/atoms/checkbox";
import { FieldDescription, FieldLegend } from "~/components/atoms/field";
import { TreeLabel, TreeRow } from "~/components/atoms/tree";

export const ModuleLegend = () => (
  <FieldLegend
    variant="label"
    className="flex w-full flex-wrap items-center justify-between gap-2"
  >
    Modules
    <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs font-normal whitespace-nowrap text-muted-foreground">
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
  reason,
  conflict = false,
}: {
  required: boolean;
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
  children: ReactNode;
  details?: ReactNode;
  reason?: string | undefined;
  conflict?: boolean;
}) => {
  const id = useId();

  return (
    <>
      <TreeRow size="sm" data-module-row>
        {required ? (
          <>
            <LockKeyhole
              aria-hidden="true"
              className="me-1 size-4 shrink-0 p-px text-muted-foreground"
            />
            <TreeLabel variant="muted">
              {children}
              <span className="sr-only"> (automatically included)</span>
            </TreeLabel>
          </>
        ) : (
          <>
            <span className="relative me-1 inline-flex shrink-0">
              <Checkbox
                id={id}
                checked={checked}
                disabled={disabled}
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
            <TreeLabel
              render={<label htmlFor={id} />}
              variant={disabled ? "muted" : undefined}
              className={disabled ? undefined : "cursor-pointer"}
            >
              {children}
            </TreeLabel>
          </>
        )}
        {details}
      </TreeRow>
      {reason && (
        <div className="pb-1 pl-6">
          <FieldDescription id={id + "-reason"}>{reason}</FieldDescription>
        </div>
      )}
    </>
  );
};
