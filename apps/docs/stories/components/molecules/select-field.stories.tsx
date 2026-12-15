import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, waitFor, within } from "storybook/test";
import { SelectField } from "~/components/molecules/select-field";
import renderSources from "./select-field.stories.tsx?story-renders";

/** Choose a value from a list. An empty string represents no selection. */
const meta = {
  title: "molecules/SelectField",
  component: SelectField,
  argTypes: {
    value: { name: "Initial value", control: "text" },
    onChange: { control: false },
  },
  parameters: {
    layout: "padded",
    docs: { source: { code: renderSources["RenderSelectField"] } },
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
} satisfies Meta<typeof SelectField>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Set allowClear to let the reader return to None after choosing a linter. */
export const Default: Story = {
  name: "None",
};

export const ShouldChooseAndClear: Story = {
  tags: ["!dev", "!autodocs"],
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const field = canvas.getByRole("combobox", { name: args.label });
    const body = within(canvasElement.ownerDocument.body);

    await expect(field).toHaveTextContent("None");
    await expect(field).toHaveAccessibleDescription(args.description);
    await userEvent.click(field);

    const options = within(
      await body.findByRole("listbox", { name: args.label }),
    );

    await userEvent.click(options.getByRole("option", { name: "Oxlint" }));
    await expect(args.onChange).toHaveBeenCalledWith("oxlint");
    await waitFor(() => expect(field).toHaveTextContent("Oxlint"));
    await userEvent.click(field);

    const reopened = within(
      await body.findByRole("listbox", { name: args.label }),
    );

    await userEvent.click(reopened.getByRole("option", { name: "None" }));
    await expect(args.onChange).toHaveBeenLastCalledWith("");
    await expect(field).toHaveTextContent("None");
  },
};

/** Keep a saved value visible when the available options change. */
export const Unavailable: Story = {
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
};
