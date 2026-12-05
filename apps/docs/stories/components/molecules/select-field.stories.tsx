import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";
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
  tags: ["manifest"],
  parameters: { controls: { disableSaveFromUI: true } },
  render: function Render(args) {
    const [value, setValue] = useState("");

    return <SelectField {...args} value={value} onChange={setValue} />;
  },
  play: async ({ args, canvas, canvasElement }) => {
    const field = canvas.getByRole("combobox", { name: "Lint" });
    const popup = within(canvasElement.ownerDocument.body);

    await expect(field).toHaveTextContent("None");
    await expect(field).toHaveAccessibleDescription(args.description);
    await userEvent.click(field);
    await userEvent.click(await popup.findByRole("option", { name: "Oxlint" }));
    await expect(field).toHaveTextContent("Oxlint");
    await userEvent.click(field);
    await userEvent.click(await popup.findByRole("option", { name: "None" }));
    await expect(field).toHaveTextContent("None");
  },
};

export const Unavailable: Story = {
  tags: ["manifest"],
  parameters: { controls: { disableSaveFromUI: true } },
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
