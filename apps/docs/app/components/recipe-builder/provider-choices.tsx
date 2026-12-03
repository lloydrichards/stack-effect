import { useId } from "react";
import {
  RadioGroup,
  RadioGroupChoice,
  RadioGroupChoiceLabel,
} from "~/components/atoms/radio-group";

type ProviderChoice = {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean | undefined;
};

export const ProviderChoices = ({
  label,
  capability,
  choices,
  value,
  onSelect,
}: {
  readonly label: string;
  readonly capability?: string;
  readonly choices: ReadonlyArray<ProviderChoice>;
  readonly value?: string | undefined;
  readonly onSelect: (value: string) => void;
}) => {
  const name = useId();

  return (
    <fieldset>
      <legend id={name + "-label"} className="mb-2 text-sm font-medium">
        {label}
      </legend>
      <RadioGroup
        layout="inline"
        data-provider-capability={capability}
        aria-labelledby={name + "-label"}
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
          </RadioGroupChoice>
        ))}
      </RadioGroup>
    </fieldset>
  );
};
