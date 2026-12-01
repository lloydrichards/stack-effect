import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";
import { DisclosurePanel } from "~/components/molecules/disclosure-panel";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";

/**
 * A titled card section that expands and collapses its content, with optional
 * meta and action slots in the header.
 */
const meta = {
  title: "molecules/DisclosurePanel",
  component: DisclosurePanel,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    title: "Catalog sources",
    description: "Registries used to resolve targets and modules.",
    children: (
      <p className="p-4 text-sm text-muted-foreground">
        Official catalog, pinned to the latest published digest.
      </p>
    ),
  },
} satisfies Meta<typeof DisclosurePanel>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Open: Story = {
  args: { defaultOpen: true },
};

/**
 * Meta renders inside the trigger; actions sit beside it so they stay
 * independently focusable.
 */
export const WithMetaAndActions: Story = {
  args: {
    defaultOpen: true,
    meta: <Badge variant="secondary">2 sources</Badge>,
    actions: (
      <Button variant="ghost" size="sm">
        Add
      </Button>
    ),
  },
};

export const ShouldToggleContent: Story = {
  name: "should show content when the trigger is clicked",
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas }) => {
    const trigger = canvas.getByRole("button", { name: /catalog sources/i });
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(trigger);
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(canvas.getByText(/official catalog/i)).toBeVisible();
  },
};
