import type { Meta, StoryObj } from "@storybook/react-vite";
import { AlertCircle } from "lucide-react";
import { expect } from "storybook/test";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "~/components/atoms/alert";
import { Button } from "~/components/atoms/button";

/** Draw attention to a short message. */
const meta = {
  id: "ui-base-alert",
  title: "atoms/Alert",
  component: Alert,
  tags: ["autodocs"],
  parameters: { layout: "padded", docs: { source: { type: "dynamic" } } },
} satisfies Meta<typeof Alert>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Pair a short title with details when readers need more context. */
export const Default: Story = {
  render: () => (
    <Alert>
      <AlertTitle>Changes saved</AlertTitle>
      <AlertDescription>Your preferences are up to date.</AlertDescription>
    </Alert>
  ),
};

/** Use the destructive variant to call out a problem. */
export const Destructive: Story = {
  render: () => (
    <Alert variant="destructive">
      <AlertCircle aria-hidden="true" />
      <AlertTitle>Session expired</AlertTitle>
      <AlertDescription>Sign in again to continue.</AlertDescription>
    </Alert>
  ),
};

/** Use AlertAction to place a compact action at the end of the alert. */
export const Action: Story = {
  render: () => (
    <Alert>
      <AlertTitle>Updates paused</AlertTitle>
      <AlertDescription>
        Resume updates to keep this device current.
      </AlertDescription>
      <AlertAction>
        <Button type="button" size="xs">
          Resume
        </Button>
      </AlertAction>
    </Alert>
  ),
  play: async ({ canvas }) => {
    const title = canvas.getByText("Updates paused").getBoundingClientRect();

    const action = canvas
      .getByRole("button", { name: "Resume" })
      .getBoundingClientRect();

    await expect(action.left).toBeGreaterThanOrEqual(title.right);
    await expect(action.top).toBeCloseTo(title.top);
  },
};
