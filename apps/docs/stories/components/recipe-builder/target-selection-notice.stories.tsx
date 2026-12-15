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

/** A local edit can restore the previous selection. */
export const Default: Story = {
  args: { onUndo: fn() },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Undo removal" }));
    await expect(args.onUndo).toHaveBeenCalledOnce();
  },
};

/** A shared URL has no local selection to restore. */
export const SharedRecipe: Story = {
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(args.message);
    await expect(
      canvas.queryByRole("button", { name: "Undo removal" }),
    ).not.toBeInTheDocument();
  },
};
