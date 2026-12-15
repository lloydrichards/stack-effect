import { AsyncResult } from "effect/reactivity";
import { expect } from "storybook/test";
import { RecipeBuilderPreviewContext } from "~/components/recipe-builder/recipe-builder-context";
import { RecipeCommand } from "~/components/recipe-builder/recipe-command";
import preview from "../../../.storybook/preview";
import { BuilderStoryState } from "../../../test/components/recipe-builder/builder-story-fixture";

/** Copy the current recipe once Builder has resolved all required choices. */
const meta = preview.meta({
  title: "recipe-builder/RecipeCommand",
  component: RecipeCommand,
  tags: ["!autodocs"],
  args: { reviewingTarget: false },
  decorators: (Story) => (
    <BuilderStoryState>
      <Story />
    </BuilderStoryState>
  ),
});

export const Default = meta.story({});

/** Reviewing a target leaves the command unchanged until the reader adds it. */
export const ReviewingTarget = meta.story({
  args: { reviewingTarget: true },
});

/** Prevent copying a stale command while Builder generates the next preview. */
export const Generating = meta.story({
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
});
