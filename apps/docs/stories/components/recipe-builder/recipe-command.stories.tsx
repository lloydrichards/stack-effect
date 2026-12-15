import type { Meta, StoryObj } from "@storybook/react-vite";
import { AsyncResult } from "effect/reactivity";
import { expect } from "storybook/test";
import { RecipeBuilderPreviewContext } from "~/components/recipe-builder/recipe-builder-context";
import { RecipeCommand } from "~/components/recipe-builder/recipe-command";
import { BuilderStoryState } from "../../../test/components/recipe-builder/builder-story-fixture";

/** Copy the current recipe once Builder has resolved all required choices. */
const meta = {
  title: "recipe-builder/RecipeCommand",
  component: RecipeCommand,
  tags: ["!autodocs"],
  args: { reviewingTarget: false },
  decorators: (Story) => (
    <BuilderStoryState>
      <Story />
    </BuilderStoryState>
  ),
} satisfies Meta<typeof RecipeCommand>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Reviewing a target leaves the command unchanged until the reader adds it. */
export const ReviewingTarget: Story = {
  args: { reviewingTarget: true },
};

/** Prevent copying a stale command while Builder generates the next preview. */
export const Generating: Story = {
  decorators: (Story) => (
    <RecipeBuilderPreviewContext
      value={{ canPreview: true, previewResult: AsyncResult.initial(true) }}
    >
      <Story />
    </RecipeBuilderPreviewContext>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Generating command…")).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Copy command" }),
    ).toBeDisabled();
  },
};
