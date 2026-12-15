import { useState } from "react";
import { expect, fn, waitFor, within } from "storybook/test";
import { SelectField } from "~/components/molecules/select-field";
import preview from "../../../.storybook/preview";
import { renderSource } from "./select-field.stories.tsx?story-renders";

/** Choose a value from a list. An empty string represents no selection. */
const meta = preview.meta({
  title: "molecules/SelectField",
  component: SelectField,
  argTypes: {
    value: { name: "Initial value", control: "text" },
    onChange: { control: false },
  },
  parameters: {
    layout: "padded",
    docs: { source: { code: renderSource("RenderSelectField") } },
  },
  decorators: (Story, { args }) => (
    <div className="max-w-lg">
      <Story key={args.value} />
    </div>
  ),
  args: {
    label: "Lint",
    value: "",
    onChange: fn(),
    description: "Checks code for common mistakes.",
    options: [{ value: "oxlint", label: "Oxlint" }],
    allowClear: true,
  },
  render: function RenderSelectField(args) {
    const [value, setValue] = useState(args.value);

    return (
      <SelectField
        {...args}
        value={value}
        onChange={(next) => {
          setValue(next);
          args.onChange(next);
        }}
      />
    );
  },
});

/** Set allowClear to let the reader return to None after choosing a linter. */
export const Default = meta.story({
  name: "None",
});

export const ShouldChooseAndClear = meta.story({
  tags: ["!dev", "!autodocs"],
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const field = canvas.getByRole("combobox", { name: args.label });
    const body = within(canvasElement.ownerDocument.body);

    const choose = async (name: string) => {
      await userEvent.click(field);
      const listbox = await body.findByRole("listbox", { name: args.label });

      await userEvent.click(within(listbox).getByRole("option", { name }));
      // Base UI keeps the closed list mounted for keyboard typeahead.
      await waitFor(() => expect(listbox).not.toBeVisible());
    };

    await expect(field).toHaveTextContent("None");
    await expect(field).toHaveAccessibleDescription(args.description);

    await choose("Oxlint");
    await expect(args.onChange).toHaveBeenCalledWith("oxlint");
    await expect(field).toHaveTextContent("Oxlint");

    await choose("None");
    await expect(args.onChange).toHaveBeenLastCalledWith("");
    await expect(field).toHaveTextContent("None");
    await waitFor(() => expect(field).toHaveFocus());
  },
});

/** Keep a saved value visible when the available options change. */
export const Unavailable = meta.story({
  args: { value: "biome" },
  play: async ({ args, canvas }) => {
    const field = canvas.getByRole("combobox", { name: args.label });
    const error = `${args.value} is unavailable. Choose another option.`;

    await expect(field).toHaveTextContent(`${args.value} (unavailable)`);
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(canvas.getByRole("alert")).toHaveTextContent(error);
    await expect(field).toHaveAccessibleDescription(
      [args.description, error].filter(Boolean).join(" "),
    );
  },
});
