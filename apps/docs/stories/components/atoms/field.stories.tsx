import type { Meta, StoryObj } from "@storybook/react-vite";
import { useId, useState } from "react";
import { expect } from "storybook/test";
import { Checkbox } from "~/components/atoms/checkbox";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "~/components/atoms/field";
import { Input } from "~/components/atoms/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/atoms/select";

/** Pair controls with visible labels, associated help text, and inline errors. */
const meta = {
  id: "ui-base-field",
  title: "atoms/Field",
  component: Field,
  tags: ["autodocs"],
  parameters: { layout: "centered", controls: { disable: true } },
  decorators: [
    (Story) => (
      <div className="w-full max-w-md">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Field>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Link the help and visible validation error to the input. */
export const WithInput: Story = {
  name: "Target name validation",
  render: function Render() {
    const id = useId();
    const [name, setName] = useState("");
    const invalid = name.trim() === "";

    return (
      <Field data-invalid={invalid}>
        <FieldLabel htmlFor={id}>Target name</FieldLabel>
        <Input
          id={id}
          value={name}
          required
          onChange={(event) => setName(event.target.value)}
          aria-invalid={invalid}
          aria-describedby={invalid ? `${id}-help ${id}-error` : id + "-help"}
        />
        <FieldDescription id={id + "-help"}>
          Used in the generated repository, for example apps/api.
        </FieldDescription>
        <FieldError
          id={id + "-error"}
          errors={invalid ? [{ message: "Enter a target name." }] : []}
        />
      </Field>
    );
  },
};

/** Keep the saved choice visible when it becomes unavailable and offer None to clear it. */
export const WithSelect: Story = {
  name: "Unavailable tooling selection",
  render: function Render() {
    const id = useId();
    const [value, setValue] = useState("legacy");
    const unavailable = value === "legacy";

    return (
      <Field data-invalid={unavailable}>
        <FieldLabel htmlFor={id}>Lint</FieldLabel>
        <FieldDescription id={id + "-help"}>
          Choose a linter for the selected runtime.
        </FieldDescription>
        <Select
          value={value}
          onValueChange={(next) => setValue(next ?? "none")}
        >
          <SelectTrigger
            id={id}
            aria-invalid={unavailable}
            aria-describedby={
              unavailable ? `${id}-help ${id}-error` : id + "-help"
            }
          >
            <SelectValue>
              {unavailable
                ? "Saved linter (unavailable)"
                : value === "none"
                  ? "None"
                  : "Oxlint"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent listLabel="Lint">
            <SelectGroup>
              <SelectItem value="none">None</SelectItem>
              <SelectItem value="oxlint">Oxlint</SelectItem>
              <SelectItem value="legacy" disabled>
                Saved linter (unavailable)
              </SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
        {unavailable && (
          <FieldError id={id + "-error"}>
            Choose a linter or select None.
          </FieldError>
        )}
      </Field>
    );
  },
};

/** Let each labeled tile select one option in a set. */
export const Divided: Story = {
  name: "Repository and DX",
  render: function Render() {
    const id = useId();

    return (
      <FieldSet>
        <FieldLegend variant="label">Repository and DX</FieldLegend>
        <FieldGroup
          data-slot="checkbox-group"
          variant="divided"
          className="grid grid-cols-1 sm:grid-cols-2"
        >
          <FieldLabel variant="tile" htmlFor={id + "-git"}>
            <Checkbox id={id + "-git"} defaultChecked />
            Git
          </FieldLabel>
          <FieldLabel variant="tile" htmlFor={id + "-devenv"}>
            <Checkbox id={id + "-devenv"} />
            Devenv
          </FieldLabel>
        </FieldGroup>
      </FieldSet>
    );
  },
};

export const ShouldClearRequiredError: Story = {
  ...WithInput,
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, userEvent }) => {
    const field = canvas.getByRole("textbox", { name: "Target name" });
    await expect(field).toBeInvalid();
    await expect(field).toHaveAccessibleDescription(/Enter a target name/);
    await userEvent.type(field, "api");
    await expect(field).toBeValid();
    await expect(
      canvas.queryByText("Enter a target name."),
    ).not.toBeInTheDocument();
    await expect(field).toHaveAccessibleDescription(
      "Used in the generated repository, for example apps/api.",
    );
  },
};
