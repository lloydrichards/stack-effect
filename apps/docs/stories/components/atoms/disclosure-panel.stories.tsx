import type { ComponentProps } from "react";
import { expect } from "storybook/test";
import { Badge } from "~/components/atoms/badge";
import {
  DisclosurePanel,
  DisclosurePanelContent,
  DisclosurePanelTrigger,
} from "~/components/atoms/disclosure-panel";
import preview from "../../../.storybook/preview";

type StoryArgs = Pick<ComponentProps<typeof DisclosurePanelTrigger>, "meta">;

/**
 * A titled card section that expands and collapses its content, with optional
 * metadata in the header.
 */
const meta = preview.type<{ args: StoryArgs }>().meta({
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
});

export const Default = meta.story({});

export const Open = meta.story({
  args: { defaultOpen: true },
});

/** Use the flush treatment where the surrounding layout supplies the divider. */
export const Flush = meta.story({
  args: { variant: "flush", defaultOpen: true },
});

/**
 * Metadata summarizes the panel contents in the trigger.
 */
export const WithMetadata = meta.story({
  args: {
    defaultOpen: true,
    meta: <Badge variant="secondary">2 sources</Badge>,
  },
});

export const ShouldToggleContent = meta.story({
  name: "should show content when the trigger is clicked",
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, userEvent }) => {
    const trigger = canvas.getByRole("button", { name: /catalog sources/i });
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(trigger);
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(canvas.getByText(/official catalog/i)).toBeVisible();
  },
});
