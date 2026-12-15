import type { Meta, StoryObj } from "@storybook/react-vite";
import { AsyncResult } from "effect/reactivity";
import { expect } from "storybook/test";
import { RecipeBuilderPreviewContext } from "~/components/recipe-builder/recipe-builder-context";
import { RepositoryExplorer } from "~/components/recipe-builder/repository-explorer";
import { RecipeBuilderRpcError } from "~/workers/recipe-builder/domain";
import { BuilderStoryState } from "../../../test/components/recipe-builder/builder-story-fixture";

/** The repository follows the selected target as Builder generates files. */
const meta = {
  title: "recipe-builder/RepositoryExplorer",
  component: RepositoryExplorer,
  tags: ["!autodocs"],
} satisfies Meta<typeof RepositoryExplorer>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { activeFolder: "apps/web" },
  decorators: (Story) => (
    <BuilderStoryState withTarget>
      <Story />
    </BuilderStoryState>
  ),
  play: async ({ canvas, userEvent }) => {
    const toggle = canvas.getByRole("button", { name: /Generated repository/ });
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
  },
};

export const Generating: Story = {
  decorators: (Story) => (
    <RecipeBuilderPreviewContext
      value={{ canPreview: true, previewResult: AsyncResult.initial(true) }}
    >
      <Story />
    </RecipeBuilderPreviewContext>
  ),
};

/** An incomplete selection needs more input before the preview can start. */
export const IncompleteSelection: Story = {
  decorators: (Story) => (
    <RecipeBuilderPreviewContext
      value={{ canPreview: false, previewResult: AsyncResult.initial() }}
    >
      <Story />
    </RecipeBuilderPreviewContext>
  ),
};

/** Builder shows the specific error above the repository. */
export const PreviewFailed: Story = {
  decorators: (Story) => (
    <RecipeBuilderPreviewContext
      value={{
        canPreview: true,
        previewResult: AsyncResult.fail(
          new RecipeBuilderRpcError({ message: "Unable to generate files." }),
        ),
      }}
    >
      <Story />
    </RecipeBuilderPreviewContext>
  ),
};
