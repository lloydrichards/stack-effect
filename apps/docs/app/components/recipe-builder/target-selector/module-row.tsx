import { LockKeyhole, X } from "lucide-react";
import { useId, type ReactNode } from "react";
import { Checkbox } from "~/components/atoms/checkbox";
import { FieldDescription } from "~/components/atoms/field";
import { cn } from "~/lib/utils";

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
      <div className="module-row relative flex min-h-8 items-center gap-x-1 py-1 text-sm/5">
        {required ? (
          <>
            <LockKeyhole
              aria-hidden="true"
              className="me-1 size-4 shrink-0 p-px text-muted-foreground"
            />
            <span className="min-w-0 wrap-anywhere text-muted-foreground">
              {children}
              <span className="sr-only"> (automatically included)</span>
            </span>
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
            <label
              htmlFor={id}
              className={cn(
                "min-w-0 wrap-anywhere",
                disabled ? "text-muted-foreground" : "cursor-pointer",
              )}
            >
              {children}
            </label>
          </>
        )}
        {details}
      </div>
      {reason && (
        <div className="pb-1 pl-6">
          <FieldDescription id={id + "-reason"}>{reason}</FieldDescription>
        </div>
      )}
    </>
  );
};
