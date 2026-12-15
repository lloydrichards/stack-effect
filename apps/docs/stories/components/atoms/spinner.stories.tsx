import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge } from "~/components/atoms/badge";
import { Button } from "~/components/atoms/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/atoms/empty";
import { Spinner } from "~/components/atoms/spinner";

/**
 * Name a standalone spinner. Let surrounding text announce progress when a label is already visible.
 */
const meta = {
  id: "ui-base-spinner",
  title: "atoms/Spinner",
  component: Spinner,
  tags: ["autodocs"],
  parameters: {
    layout: "centered",
  },
} satisfies Meta<typeof Spinner>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Give a standalone loading indicator an accessible name. */
export const Default: Story = { args: { "aria-label": "Loading catalog" } };

/**
 * Add a spinner to a button to indicate a loading state.
 */
export const WithButton: Story = {
  render: (args) => (
    <Button disabled size="sm">
      <Spinner {...args} />
      Loading catalog…
    </Button>
  ),
};

/**
 * Use a badge for a background task that leaves other actions available.
 */
export const WithBadge: Story = {
  render: (args) => (
    <Badge>
      <Spinner {...args} />
      Syncing
    </Badge>
  ),
};

/**
 * Explain what will appear once the operation finishes.
 */
export const WithEmpty: Story = {
  render: (args) => (
    <Empty className="w-full">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Spinner {...args} />
        </EmptyMedia>
        <EmptyTitle>Preparing the preview</EmptyTitle>
        <EmptyDescription>
          The generated files will appear here when the preview is ready.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="outline" size="sm">
          Cancel
        </Button>
      </EmptyContent>
    </Empty>
  ),
};
