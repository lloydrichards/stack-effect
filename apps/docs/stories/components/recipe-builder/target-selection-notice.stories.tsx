import { expect, fn } from "storybook/test";
import { TargetSelectionNotice } from "~/components/recipe-builder/target-selection-notice";
import preview from "../../../.storybook/preview";

const meta = preview.meta({
  title: "recipe-builder/TargetSelectionNotice",
  component: TargetSelectionNotice,
  tags: ["!autodocs"],
  args: {
    message:
      "These modules could not be resolved in the current catalog and were removed: client-react-cluster-counter.",
  },
});

/** A local edit can restore the previous selection. */
export const Default = meta.story({
  args: { onUndo: fn() },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Undo removal" }));
    await expect(args.onUndo).toHaveBeenCalledOnce();
  },
});

/** A shared URL has no local selection to restore. */
export const SharedRecipe = meta.story({
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(args.message);
    await expect(
      canvas.queryByRole("button", { name: "Undo removal" }),
    ).not.toBeInTheDocument();
  },
});
