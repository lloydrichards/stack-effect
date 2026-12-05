import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { expect, userEvent } from "storybook/test";
import { Badge } from "~/components/atoms/badge";
import {
  DisclosurePanel,
  DisclosurePanelContent,
  DisclosurePanelTrigger,
} from "~/components/atoms/disclosure-panel";

type StoryArgs = ComponentProps<typeof DisclosurePanel> &
  Pick<ComponentProps<typeof DisclosurePanelTrigger>, "meta">;

/**
 * A titled card section that expands and collapses its content, with optional
 * metadata in the header.
 */
const meta = {
  id: "molecules-disclosurepanel",
  title: "atoms/DisclosurePanel",
  component: DisclosurePanel,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  render: (args) => {
    const { meta: metadata, ...panelProps } = args;

    return (
      <DisclosurePanel {...panelProps}>
        <DisclosurePanelTrigger
          description="Registries used to resolve targets and modules."
          meta={metadata}
        >
          Catalog sources
        </DisclosurePanelTrigger>
        <DisclosurePanelContent>
          <p className="p-4 text-sm text-muted-foreground">
            Official catalog, pinned to the latest published digest.
          </p>
        </DisclosurePanelContent>
      </DisclosurePanel>
    );
  },
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Open: Story = {
  args: { defaultOpen: true },
};

/** Use the flush treatment where the surrounding layout supplies the divider. */
export const Flush: Story = {
  args: { variant: "flush", defaultOpen: true },
};

/**
 * Metadata summarizes the panel contents in the trigger.
 */
export const WithMetadata: Story = {
  args: {
    defaultOpen: true,
    meta: <Badge variant="secondary">2 sources</Badge>,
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
