import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";
import { TargetOverview } from "~/components/recipe-builder/target-selector/target-overview";
import { TargetWorkspace } from "~/components/recipe-builder/target-selector/target-workspace";
import { useTargetEditor } from "~/components/recipe-builder/target-selector/use-target-editor";
import { BuilderStoryState } from "../../../../test/components/recipe-builder/builder-story-fixture";
import {
  clientModuleFixture,
  clientTargetFixture,
  serverTargetFixture,
} from "../../../../test/components/recipe-builder/recipe-fixtures";

const targets = [
  { ...clientTargetFixture, modules: [clientModuleFixture.id] },
  { ...serverTargetFixture, addedByDependency: true },
];

const meta = {
  title: "recipe-builder/TargetOverview",
  component: TargetOverview,
  tags: ["!autodocs"],
  parameters: { layout: "padded" },
  argTypes: {
    children: { control: false },
    headingRef: { table: { disable: true } },
    selectedTargetId: { control: false },
  },
  decorators: (Story) => (
    <BuilderStoryState targets={targets}>
      <Story />
    </BuilderStoryState>
  ),
  render: function Render() {
    const editor = useTargetEditor();
    return <TargetWorkspace editor={editor} runtime="bun" />;
  },
} satisfies Meta<typeof TargetOverview>;

export default meta;

type Story = StoryObj;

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
  play: async ({ canvas }) => {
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
    api.focus();
    await userEvent.keyboard("{Enter}");
    await expect(web).toHaveAttribute("aria-expanded", "false");
    await expect(api).toHaveAttribute("aria-expanded", "true");
  },
};
