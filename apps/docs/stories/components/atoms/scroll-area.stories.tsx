import type { Meta, StoryObj } from "@storybook/react-vite";
import { ScrollArea } from "~/components/atoms/scroll-area";

/**
 * Keep a long list within the available space in a panel.
 */
const meta = {
  id: "ui-base-scrollarea",
  title: "atoms/ScrollArea",
  component: ScrollArea,
  tags: ["autodocs"],
  args: {
    className: "mx-auto h-32 w-full max-w-80 rounded-md border",
    viewportClassName: "p-4",
  },
  render: (args) => (
    <ScrollArea {...args}>
      <ul aria-label="Available modules">
        <li>HTTP API Endpoints</li>
        <li>OpenAPI</li>
        <li>Scalar</li>
        <li>Todo List</li>
        <li>Postgres</li>
        <li>SQLite</li>
        <li>Local Grafana</li>
        <li>Graph Task Planner</li>
      </ul>
    </ScrollArea>
  ),
  parameters: {
    layout: "padded",
  },
} satisfies Meta<typeof ScrollArea>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Scroll to see the remaining modules without moving the rest of the page.
 */
export const Default: Story = {};
