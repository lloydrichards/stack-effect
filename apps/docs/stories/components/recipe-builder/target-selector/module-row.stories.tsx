import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent } from "storybook/test";
import { ModuleRow } from "~/components/recipe-builder/target-selector/module-row";

const meta = {
  title: "recipe-builder/ModuleRow",
  component: ModuleRow,
  parameters: { layout: "padded" },
  args: { required: false, checked: false, disabled: false, onToggle: fn() },
} satisfies Meta<typeof ModuleRow>;

export default meta;

type Story = StoryObj<typeof meta>;

/** A checkbox lets the user add or remove an optional module. */
export const OptionalModule: Story = {
  args: { children: "Persisted Queue" },
  render: function Render(args) {
    const [checked, setChecked] = useState(args.checked);
    return (
      <ModuleRow
        {...args}
        checked={checked}
        onToggle={() => {
          setChecked(!checked);
          args.onToggle();
        }}
      />
    );
  },
  play: async ({ canvas }) => {
    const module = canvas.getByRole("checkbox", { name: "Persisted Queue" });
    await expect(module).not.toBeChecked();
    await userEvent.click(canvas.getByText("Persisted Queue"));
    await expect(module).toBeChecked();
    await userEvent.keyboard(" ");
    await expect(module).not.toBeChecked();
  },
};

/** A lock identifies a module Builder included automatically. */
export const AutomaticallyIncluded: Story = {
  args: { children: "HTTP API", checked: true, required: true },
};

/** Describe a conflict next to the disabled choice. */
export const ConflictingModule: Story = {
  args: {
    children: "PostgreSQL",
    disabled: true,
    conflict: true,
    reason: "Conflicts with the selected SQLite module.",
  },
  play: async ({ canvas }) => {
    const module = canvas.getByRole("checkbox", { name: "PostgreSQL" });
    await expect(module).toHaveAttribute("aria-disabled", "true");
    await expect(module).toHaveAccessibleDescription(
      "Conflicts with the selected SQLite module.",
    );
  },
};
