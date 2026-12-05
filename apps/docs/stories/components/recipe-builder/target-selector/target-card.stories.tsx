import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent } from "storybook/test";
import { FieldDescription } from "~/components/atoms/field";
import {
  TargetPanel,
  TargetPanelContent,
} from "~/components/molecules/target-panel";
import { TargetCard } from "~/components/recipe-builder/target-selector/target-card";
import { TargetOverviewList } from "~/components/recipe-builder/target-selector/target-overview";
import renderSources from "./target-card.stories.tsx?story-renders";

const meta = {
  title: "recipe-builder/TargetCard",
  component: TargetCard,
  tags: ["!autodocs"],
  parameters: {
    layout: "padded",
    controls: { disableSaveFromUI: false },
    docs: { source: { code: renderSources["RenderTargetCard"] } },
  },
  args: {
    kind: "package",
    title: "Shared package",
    displayName: "domain",
    path: "packages/domain",
  },
  argTypes: { triggerRef: { table: { disable: true } } },
  render: function RenderTargetCard(args) {
    const [selectedTargetId, setSelectedTargetId] = useState<string>();

    return (
      <TargetOverviewList
        selectedTargetId={selectedTargetId}
        onSelectTarget={setSelectedTargetId}
      >
        <TargetPanel id="domain">
          <TargetCard {...args} />
          <TargetPanelContent>
            <div className="py-2">
              <FieldDescription>
                No optional modules for this target.
              </FieldDescription>
            </div>
          </TargetPanelContent>
        </TargetPanel>
      </TargetOverviewList>
    );
  },
} satisfies Meta<typeof TargetCard>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Identify the target and its directory before opening its modules. */
export const Default: Story = {};

/** Show which module included a target automatically. */
export const IncludedAutomatically: Story = {
  args: {
    origin: "Included by HTTP API Client in client-react/web",
  },
};

/** Keep a validation error visible and associated with the Modules trigger. */
export const InvalidName: Story = {
  args: {
    displayName: "domain//shared",
    path: undefined,
    nameError: "Target names must contain safe, non-empty directory segments",
  },
  play: async ({ args, canvas }) => {
    const modules = canvas.getByRole("button", {
      name: `Configure modules for ${args.displayName}, ${args.kind}`,
    });

    await userEvent.tab();
    await expect(modules).toHaveFocus();
    await expect(modules).toHaveAccessibleDescription(args.nameError);

    await userEvent.keyboard("{Enter}");
    await expect(modules).toHaveAttribute("aria-expanded", "true");
    await expect(
      canvas.getByText("No optional modules for this target."),
    ).toBeVisible();

    await userEvent.keyboard(" ");
    await expect(modules).toHaveAttribute("aria-expanded", "false");
    await expect(modules).toHaveFocus();
  },
};
