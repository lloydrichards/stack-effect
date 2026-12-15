import type { Meta, StoryObj } from "@storybook/react-vite";
import { Plus } from "lucide-react";
import type { ComponentProps } from "react";
import { expect, fn } from "storybook/test";
import { Button } from "~/components/atoms/button";
import {
  TargetPanel,
  TargetPanelContent,
} from "~/components/molecules/target-panel";
import { TargetCard } from "~/components/recipe-builder/target-selector/target-card";
import { ActiveTargetConfiguration } from "~/components/recipe-builder/target-selector/target-configuration";
import {
  TargetOverview,
  TargetOverviewList,
} from "~/components/recipe-builder/target-selector/target-overview";
import { useTargetEditor } from "~/components/recipe-builder/target-selector/use-target-editor";
import { BuilderStoryState } from "../../../../test/components/recipe-builder/builder-story-fixture";
import {
  clientModuleFixture,
  clientTargetFixture,
  serverTargetFixture,
} from "../../../../test/components/recipe-builder/recipe-fixtures";
import renderSources from "./target-overview.stories.tsx?story-renders";

const targets = [
  { ...clientTargetFixture, modules: [clientModuleFixture.id] },
  { ...serverTargetFixture, addedByDependency: true },
];

type StoryArgs = ComponentProps<typeof TargetOverview> & {
  onAddTarget: () => void;
};

const meta = {
  title: "recipe-builder/TargetOverview",
  component: TargetOverview,
  tags: ["!autodocs"],
  parameters: {
    layout: "padded",
    controls: { disableSaveFromUI: false },
    docs: { source: { code: renderSources["RenderTargetOverview"] } },
  },
  args: { children: null, onAddTarget: fn() },
  argTypes: {
    children: { control: false },
    headingRef: { table: { disable: true } },
  },
  decorators: (Story) => (
    <BuilderStoryState targets={targets}>
      <Story />
    </BuilderStoryState>
  ),
  render: function RenderTargetOverview({ onAddTarget }) {
    const editor = useTargetEditor();
    const selectedTargetId = editor.activeTarget?.id;

    return (
      <TargetOverview>
        <TargetOverviewList
          selectedTargetId={selectedTargetId}
          onSelectTarget={editor.selectTarget}
        >
          <TargetPanel id={serverTargetFixture.id}>
            <TargetCard
              kind="server"
              title="Server"
              displayName="api"
              path="apps/api"
              origin="Included by HTTP API Client in client-react/web"
            />
            <TargetPanelContent>
              {selectedTargetId === serverTargetFixture.id && (
                <ActiveTargetConfiguration editor={editor} />
              )}
            </TargetPanelContent>
          </TargetPanel>
          <TargetPanel id={clientTargetFixture.id}>
            <TargetCard
              kind="client-react"
              title="React Client"
              displayName="web"
              path="apps/web"
              selectedDirectly
            />
            <TargetPanelContent>
              {selectedTargetId === clientTargetFixture.id && (
                <ActiveTargetConfiguration editor={editor} />
              )}
            </TargetPanelContent>
          </TargetPanel>
        </TargetOverviewList>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={onAddTarget}>
            <Plus />
            Add another target
          </Button>
        </div>
      </TargetOverview>
    );
  },
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Show which target the user selected and why another target was included. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Configure modules for api, server" }),
    ).toHaveAccessibleDescription(
      "apps/api Included by HTTP API Client in client-react/web",
    );
  },
};

/** Close a target from its own trigger, then switch to another target. */
export const SwitchTargetPanels: Story = {
  name: "Switch between target panels",
  play: async ({ args, canvas, userEvent }) => {
    const web = canvas.getByRole("button", {
      name: "Configure modules for web, client-react",
    });

    const api = canvas.getByRole("button", {
      name: "Configure modules for api, server",
    });

    await userEvent.click(web);
    await expect(web).toHaveAttribute("aria-expanded", "true");
    await expect(
      canvas.getByRole("region", {
        name: "Configure modules for web, client-react",
      }),
    ).toBeVisible();

    await userEvent.keyboard(" ");
    await expect(web).toHaveAttribute("aria-expanded", "false");
    await expect(web).toHaveFocus();

    await userEvent.keyboard("{Enter}");
    await expect(web).toHaveAttribute("aria-expanded", "true");
    await userEvent.tab({ shift: true });
    await expect(api).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(web).toHaveAttribute("aria-expanded", "false");
    await expect(api).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(api);
    await expect(api).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(
      canvas.getByRole("button", { name: "Add another target" }),
    );
    await expect(args.onAddTarget).toHaveBeenCalledOnce();
  },
};
