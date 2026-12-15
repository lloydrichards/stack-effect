import type { Meta, StoryObj } from "@storybook/react-vite";
import { useId, useState } from "react";
import { expect } from "storybook/test";
import { Checkbox } from "~/components/atoms/checkbox";
import { Label } from "~/components/atoms/label";

/**
 * Associate each checkbox with a visible label. Add a description for details
 * such as a registry URL or the reason a module is unavailable.
 */
const meta = {
  id: "ui-base-checkbox",
  title: "atoms/Checkbox",
  component: Checkbox,
  tags: ["autodocs"],
  parameters: { layout: "centered", controls: { disable: true } },
} satisfies Meta<typeof Checkbox>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Catalog Explorer controls the selected state and links the registry URL. */
export const Default: Story = {
  name: "Catalog choice",
  render: function Render() {
    const id = useId();
    const [enabled, setEnabled] = useState(false);

    return (
      <div className="flex items-center gap-2">
        <Checkbox
          id={id}
          checked={enabled}
          onCheckedChange={setEnabled}
          aria-describedby={id + "-registry"}
        />
        <div>
          <Label htmlFor={id}>Team catalog</Label>
          <p id={id + "-registry"} className="text-xs text-muted-foreground">
            Custom registry · https://example.com/catalog.json
          </p>
        </div>
      </div>
    );
  },
};

/**
 * Explain why an optional module is unavailable. The builder presents
 * automatically included modules separately with a lock and explanatory text.
 */
export const Disabled: Story = {
  name: "Unavailable module",
  render: function Render() {
    const id = useId();

    return (
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Checkbox
            id={id}
            checked={false}
            disabled
            aria-describedby={id + "-reason"}
          />
          <label htmlFor={id} className="text-sm text-muted-foreground">
            Persisted Queue
          </label>
        </div>
        <p id={id + "-reason"} className="pl-6 text-xs text-muted-foreground">
          Supported runtimes: bun.
        </p>
      </div>
    );
  },
  play: async ({ canvas }) => {
    const checkbox = canvas.getByRole("checkbox", { name: "Persisted Queue" });
    await expect(checkbox).toHaveAttribute("aria-disabled", "true");
    await expect(checkbox).toHaveAccessibleDescription(
      "Supported runtimes: bun.",
    );
  },
};

export const ShouldToggleCheck: Story = {
  ...Default,
  name: "selects a catalog by label and deselects it with Space",
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, userEvent }) => {
    const checkbox = canvas.getByRole("checkbox", { name: "Team catalog" });
    await expect(checkbox).not.toBeChecked();
    await userEvent.click(canvas.getByText("Team catalog", { exact: true }));
    await expect(checkbox).toBeChecked();
    await expect(checkbox).toHaveFocus();
    await userEvent.keyboard(" ");
    await expect(checkbox).not.toBeChecked();
  },
};
