import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge } from "~/components/atoms/badge";

/** Use a badge for a short status or source label beside the item it describes. */
const meta = {
  id: "ui-base-badge",
  title: "atoms/Badge",
  component: Badge,
  tags: ["autodocs"],
  parameters: {
    layout: "centered",
    controls: { include: ["children"] },
    docs: { source: { type: "dynamic" } },
  },
  argTypes: { children: { control: "text" } },
} satisfies Meta<typeof Badge>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Use a neutral fill for a source that is up to date. */
export const Default: Story = {
  name: "Mark a current catalog",
  args: { variant: "secondary", children: "Current" },
};

/** Name the pending decision with an outline treatment. */
export const AwaitingConfirmation: Story = {
  name: "Mark a catalog awaiting confirmation",
  args: { variant: "outline", children: "Awaiting confirmation" },
};

/** Use the destructive treatment when the source failed to load. */
export const Unavailable: Story = {
  name: "Flag a failed catalog",
  args: { variant: "destructive", children: "Failed" },
};

/** Include the last validation date and time when the recipe can still use cached data. */
export const Cached: Story = {
  name: "Show when the cache was validated",
  args: {
    variant: "destructive",
    children: "Cached · validated Jun 5, 2026, 10:30 AM",
  },
};

/** Place the supplying catalog beside a target or module when several catalogs are selected. */
export const CatalogProvenance: Story = {
  name: "Name the supplying catalog",
  parameters: { controls: { include: [] } },
  render: () => (
    <div className="flex items-center gap-2 text-sm">
      Cluster Counter
      <Badge variant="outline">
        <code>labs</code>
      </Badge>
    </div>
  ),
};
