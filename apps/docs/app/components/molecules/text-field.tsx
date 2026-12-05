import { useId, type ComponentProps } from "react";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "~/components/atoms/field";
import { Input } from "~/components/atoms/input";
import { cn } from "~/lib/utils";

type TextFieldProps = Omit<
  ComponentProps<typeof Input>,
  | "aria-describedby"
  | "aria-invalid"
  | "children"
  | "className"
  | "render"
  | "type"
> & {
  label: string;
  className?: string | undefined;
  density?: "default" | "compact";
  hint?: string;
  errors?: ComponentProps<typeof FieldError>["errors"];
  invalid?: boolean;
  type?: "text" | "search" | "url";
};

export const TextField = ({
  id,
  label,
  hint,
  errors,
  invalid = false,
  disabled,
  className,
  density = "default",
  ...inputProps
}: TextFieldProps) => {
  const generatedId = useId();
  const inputId = id ?? generatedId;

  const hintId = hint ? `${inputId}-hint` : undefined;
  const fieldErrors = errors?.filter((error) => error?.message) ?? [];
  const errorId = fieldErrors.length ? `${inputId}-error` : undefined;

  const isInvalid = invalid || errorId !== undefined;
  const descriptionIds = [hintId, errorId].filter(Boolean);

  return (
    <Field
      className={cn(density === "compact" && "gap-1 sm:gap-2", className)}
      data-invalid={isInvalid}
      data-disabled={disabled ? true : undefined}
    >
      <FieldLabel htmlFor={inputId}>{label}</FieldLabel>
      <Input
        {...inputProps}
        id={inputId}
        disabled={disabled}
        aria-invalid={isInvalid}
        aria-describedby={
          descriptionIds.length ? descriptionIds.join(" ") : undefined
        }
      />
      {hintId && <FieldDescription id={hintId}>{hint}</FieldDescription>}
      {errorId && <FieldError id={errorId} errors={fieldErrors} />}
    </Field>
  );
};
