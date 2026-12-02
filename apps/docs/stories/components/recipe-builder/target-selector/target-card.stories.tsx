import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { TargetCard } from "~/components/recipe-builder/target-selector/target-card";
import { TargetOverviewList } from "~/components/recipe-builder/target-selector/target-overview";
import {
  TargetPanel,
  TargetPanelContent,
} from "~/components/recipe-builder/target-selector/target-panel";

const meta = {
  title: "recipe-builder/TargetCard",
  component: TargetCard,
  tags: ["!autodocs"],
  parameters: { layout: "padded" },
  args: {
    kind: "package",
    title: "Shared package",
    displayName: "domain",
    path: "packages/domain",
  },
  argTypes: { triggerRef: { table: { disable: true } } },
  render: function Render(args) {
    const [selectedTargetId, setSelectedTargetId] = useState<string>();
    return (
      <TargetOverviewList
        selectedTargetId={selectedTargetId}
        onSelectTarget={setSelectedTargetId}
      >
        <TargetPanel id="domain">
          <TargetCard {...args} />
          <TargetPanelContent>
            <p className="py-2 text-sm text-muted-foreground">
              No optional modules for this target.
            </p>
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
