import { useId } from "react";

type ProviderChoice = {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean | undefined;
};

export const ProviderChoices = ({
  label,
  choices,
  value,
  onSelect,
}: {
  readonly label: string;
  readonly choices: ReadonlyArray<ProviderChoice>;
  readonly value?: string | undefined;
  readonly onSelect: (value: string) => void;
}) => {
  const name = useId();
  return (
    <fieldset className="flex flex-wrap gap-x-5 gap-y-2">
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      {choices.map((choice) => (
        <label
          key={choice.value}
          className="inline-flex items-center gap-2 text-sm"
        >
          <input
            className="accent-primary"
            type="radio"
            name={name}
            value={choice.value}
            checked={value === choice.value}
            disabled={choice.disabled}
            onChange={() => onSelect(choice.value)}
          />
          {choice.label}
        </label>
      ))}
    </fieldset>
  );
};
