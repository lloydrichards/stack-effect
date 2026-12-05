import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { CommandDock } from "~/components/organisms/command-dock";

/**
 * The CLI command bar from Recipe Builder: shows the command to run and copies
 * it, or a share link, to the clipboard.
 */
const meta = {
  // Preserve Storybook links after moving the dock to Organisms.
  id: "molecules-commanddock",
  title: "organisms/CommandDock",
  component: CommandDock,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    command: "bunx stack-effect@latest init my-app --yes",
    summary: "New repository",
    // The docs page pins it to the viewport; stories render it in flow.
    sticky: false,
    onCopySuccess: fn(),
    onShareSuccess: fn(),
  },
} satisfies Meta<typeof CommandDock>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithShare: Story = {
  args: {
    shareUrl: "https://stack-effect.lloydrichards.dev/builder?name=my-app",
  },
};

export const Disabled: Story = {
  args: {
    disabled: true,
    summary: "Choose a target to build a command",
  },
};

export const LongCommand: Story = {
  args: {
    command:
      "bunx stack-effect@latest create slack-bot --runtime bun --catalog official --catalog labs=https://stack-effect.lloydrichards.dev/registry/v1/labs.json --target server/support:server-slack-bot --yes",
    summary: "1 target · 2 catalogs",
  },
};
