import type { Meta, StoryObj } from "@storybook/react-vite";
import { AgentBootstrap } from "~/components/organisms/agent-bootstrap";

/**
 * The copyable starting prompt on the "Use with coding agents" page.
 */
const meta = {
  title: "organisms/AgentBootstrap",
  component: AgentBootstrap,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof AgentBootstrap>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
