import { useId } from "react";
import { FieldDescription } from "~/components/atoms/field";
import {
  RadioGroup,
  RadioGroupChoice,
  RadioGroupChoiceDescription,
  RadioGroupChoiceLabel,
} from "~/components/atoms/radio-group";

type ProviderChoice = {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean | undefined;
  readonly reason?: string | undefined;
};

export const ProviderChoices = ({
  label,
  description,
  capability,
  choices,
  value,
  onSelect,
}: {
  readonly label: string;
  readonly description?: string;
  readonly capability?: string;
  readonly choices: ReadonlyArray<ProviderChoice>;
  readonly value?: string | undefined;
  readonly onSelect: (value: string) => void;
}) => {
  const name = useId();

  return (
    <fieldset className="min-w-0">
      <legend id={name + "-label"} className="mb-1 text-sm font-medium">
        {label}
      </legend>
      {description && (
        <FieldDescription id={name + "-description"} className="mb-1">
          {description}
        </FieldDescription>
      )}
      <RadioGroup
        layout="rows"
        data-provider-capability={capability}
        aria-labelledby={name + "-label"}
        aria-describedby={description ? name + "-description" : undefined}
        name={name}
        value={value ?? null}
        onValueChange={(next) => {
          if (next !== null) onSelect(next);
        }}
      >
        {choices.map((choice) => (
          <RadioGroupChoice
            key={choice.value}
            value={choice.value}
            disabled={choice.disabled}
          >
            <RadioGroupChoiceLabel>{choice.label}</RadioGroupChoiceLabel>
            {choice.reason && (
              <RadioGroupChoiceDescription reveal="always">
                {choice.reason}
              </RadioGroupChoiceDescription>
            )}
          </RadioGroupChoice>
        ))}
      </RadioGroup>
    </fieldset>
  );
};
