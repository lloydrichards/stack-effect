import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { TargetSelectionNotice } from "~/components/recipe-builder/target-selection-notice";

const meta = {
  title: "recipe-builder/TargetSelectionNotice",
  component: TargetSelectionNotice,
  tags: ["!autodocs"],
  args: {
    message:
      "These modules could not be resolved in the current catalog and were removed: client-react-cluster-counter.",
  },
} satisfies Meta<typeof TargetSelectionNotice>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { onUndo: fn() },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Undo removal" }),
    ).toBeVisible();
  },
};

export const SharedRecipe: Story = {};
