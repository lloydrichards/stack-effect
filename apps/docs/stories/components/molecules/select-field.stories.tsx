import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, within } from "storybook/test";
import { SelectField } from "~/components/molecules/select-field";

const meta = {
  title: "molecules/SelectField",
  component: SelectField,
  tags: ["autodocs"],
  argTypes: {
    value: { control: false },
    onChange: { control: false },
  },
  parameters: { layout: "padded" },
  decorators: (Story) => (
    <div className="max-w-lg">
      <Story />
    </div>
  ),
  args: {
    label: "Lint",
    description: "Checks code for common mistakes.",
    options: [{ value: "oxlint", label: "Oxlint" }],
    allowClear: true,
  },
} satisfies Meta<typeof SelectField>;

export default meta;

type Story = Omit<StoryObj<typeof meta>, "args">;

export const Default: Story = {
  name: "None",
  render: function Render(args) {
    const [value, setValue] = useState("");

    return <SelectField {...args} value={value} onChange={setValue} />;
  },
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
    await expect(field).toHaveTextContent("Oxlint");
    await userEvent.click(field);

    const reopened = within(
      await body.findByRole("listbox", { name: args.label }),
    );

    await userEvent.click(reopened.getByRole("option", { name: "None" }));
    await expect(field).toHaveTextContent("None");
  },
};

export const Unavailable: Story = {
  render: function Render(args) {
    const [value, setValue] = useState("biome");

    return <SelectField {...args} value={value} onChange={setValue} />;
  },
  play: async ({ args, canvas }) => {
    const field = canvas.getByRole("combobox", { name: "Lint" });
    const error = "biome is unavailable. Choose another option.";

    await expect(field).toHaveTextContent("biome (unavailable)");
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(canvas.getByRole("alert")).toHaveTextContent(error);
    await expect(field).toHaveAccessibleDescription(
      `${args.description} ${error}`,
    );
  },
};
