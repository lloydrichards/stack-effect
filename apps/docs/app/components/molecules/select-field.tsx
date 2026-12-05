import { useId } from "react";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "~/components/atoms/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/atoms/select";

type SelectFieldProps = {
  id?: string;
  label: string;
  value: string;
  description?: string;
  options: ReadonlyArray<{
    value: string;
    label: string;
    disabled?: boolean;
  }>;
  allowClear?: boolean;
  onChange: (value: string) => void;
};

const none = "__none__";

export const SelectField = ({
  id,
  label,
  description,
  value,
  options,
  allowClear = false,
  onChange,
}: SelectFieldProps) => {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const selectedOption = options.find((option) => option.value === value);

  const unavailable =
    value.length > 0 &&
    (selectedOption === undefined || selectedOption.disabled === true);

  const descriptionId = description ? `${fieldId}-description` : undefined;
  const errorId = unavailable ? `${fieldId}-error` : undefined;
  const descriptionIds = [descriptionId, errorId].filter(Boolean);

  return (
    <Field
      data-invalid={unavailable}
      className={
        description
          ? "sm:col-span-2 sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(8rem,38%)] sm:items-center sm:gap-x-4"
          : undefined
      }
    >
      <div className="space-y-1">
        <FieldLabel htmlFor={fieldId}>{label}</FieldLabel>
        {descriptionId && (
          <FieldDescription id={descriptionId}>{description}</FieldDescription>
        )}
      </div>
      <Select
        value={value || none}
        onValueChange={(nextValue) =>
          onChange(nextValue === none ? "" : (nextValue ?? ""))
        }
      >
        <SelectTrigger
          id={fieldId}
          className="w-full"
          aria-invalid={unavailable}
          aria-describedby={
            descriptionIds.length ? descriptionIds.join(" ") : undefined
          }
        >
          <SelectValue>
            {value.length === 0
              ? "None"
              : (selectedOption?.label ?? `${value} (unavailable)`)}
          </SelectValue>
        </SelectTrigger>
        <SelectContent listLabel={label}>
          <SelectGroup>
            {allowClear && <SelectItem value={none}>None</SelectItem>}
            {options.map((option) => (
              <SelectItem
                key={option.value}
                value={option.value}
                disabled={option.disabled}
              >
                {option.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {errorId && (
        <FieldError id={errorId}>
          {value} is unavailable. Choose another option.
        </FieldError>
      )}
    </Field>
  );
};
