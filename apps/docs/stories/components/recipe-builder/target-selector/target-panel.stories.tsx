import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { expect } from "storybook/test";
import { Button } from "~/components/atoms/button";
import {
  TargetPanel,
  TargetPanelContent,
} from "~/components/molecules/target-panel";
import { TargetCard } from "~/components/recipe-builder/target-selector/target-card";
import { ActiveTargetConfiguration } from "~/components/recipe-builder/target-selector/target-configuration";
import { TargetOverviewList } from "~/components/recipe-builder/target-selector/target-overview";
import { useTargetEditor } from "~/components/recipe-builder/target-selector/use-target-editor";
import { BuilderStoryState } from "../../../../test/components/recipe-builder/builder-story-fixture";
import { clientTargetFixture } from "../../../../test/components/recipe-builder/recipe-fixtures";
import renderSources from "./target-panel.stories.tsx?story-renders";

type StoryArgs = ComponentProps<typeof TargetPanel> & {
  showChangeAction?: boolean;
};

const meta = {
  id: "recipe-builder-targetpanel",
  title: "recipe-builder/Target configuration",
  component: TargetPanel,
  tags: ["!autodocs"],
  parameters: {
    layout: "padded",
    controls: { disableSaveFromUI: false },
    docs: { source: { code: renderSources["RenderTargetPanel"] } },
  },
  args: {
    id: clientTargetFixture.id,
    showChangeAction: false,
  },
  argTypes: {
    children: { control: false },
    id: { control: false },
  },
  decorators: (Story) => (
    <BuilderStoryState withTarget>
      <Story />
    </BuilderStoryState>
  ),
  render: function RenderTargetPanel({ id, showChangeAction }) {
    const editor = useTargetEditor();
    const selectedTargetId = editor.activeTarget?.id;

    return (
      <TargetOverviewList
        selectedTargetId={selectedTargetId}
        onSelectTarget={editor.selectTarget}
      >
        <TargetPanel id={id}>
          <TargetCard
            kind="client-react"
            title="React Client"
            displayName="web"
            path="apps/web"
          />
          {showChangeAction && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mb-3"
              onClick={() => editor.openTargetSettings(id)}
            >
              Change target
            </Button>
          )}
          <TargetPanelContent>
            {selectedTargetId === id && (
              <ActiveTargetConfiguration editor={editor} />
            )}
          </TargetPanelContent>
        </TargetPanel>
      </TargetOverviewList>
    );
  },
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Open one target to see its modules and settings together. */
export const InlineConfiguration: Story = {
  name: "Configure a target inline",
  play: async ({ canvas, userEvent }) => {
    const target = canvas.getByRole("button", {
      name: "Configure modules for web, client-react",
    });

    await userEvent.click(target);
    await expect(target).toHaveAttribute("aria-expanded", "true");
    await expect(canvas.getByText("Target settings")).toBeVisible();
    await expect(
      canvas.getByText("HTTP API Client", { exact: true }),
    ).toBeVisible();
  },
};

/** Place a separate action beside the card to open target settings directly. */
export const WithChangeAction: Story = {
  args: { showChangeAction: true },
  play: async ({ canvas, userEvent }) => {
    const trigger = canvas.getByRole("button", {
      name: "Configure modules for web, client-react",
    });

    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(
      canvas.getByRole("button", { name: "Change target" }),
    );
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(
      canvas.getByRole("textbox", { name: "Target name" }),
    ).toHaveFocus();
  },
};
