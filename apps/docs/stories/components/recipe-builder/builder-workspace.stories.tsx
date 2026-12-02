import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor } from "storybook/test";
import { BuilderWorkspace } from "~/components/recipe-builder/builder-workspace";
import { BuilderStoryState } from "../../../test/components/recipe-builder/builder-story-fixture";

const meta = {
  title: "recipe-builder/BuilderWorkspace",
  component: BuilderWorkspace,
  tags: ["!autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof BuilderWorkspace>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Start a new recipe with project setup beside the generated repository. */
export const Default: Story = {
  decorators: (Story) => (
    <BuilderStoryState>
      <Story />
    </BuilderStoryState>
  ),
};

/** Edit a recipe next to its generated repository and CLI command. */
export const TargetsAndFiles: Story = {
  name: "Review targets alongside generated files",
  decorators: (Story) => (
    <BuilderStoryState withTarget>
      <Story />
    </BuilderStoryState>
  ),
  play: async ({ canvas }) => {
    const repository = canvas.getByRole("button", {
      name: /Generated repository/,
    });
    await expect(repository).toBeVisible();
    await expect(
      canvas.getByRole("heading", { name: "Your targets" }),
    ).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "Edit setup" }));
    await waitFor(() =>
      expect(
        canvas.getByRole("heading", { name: "Set up your project" }),
      ).toHaveFocus(),
    );
    await expect(repository).toBeVisible();

    await userEvent.click(
      canvas.getByRole("button", { name: "Next: Explore targets" }),
    );
    await waitFor(() =>
      expect(
        canvas.getByRole("heading", { name: "Targets and files" }),
      ).toHaveFocus(),
    );
    await expect(
      canvas.getByRole("button", { name: "Copy command" }),
    ).toBeEnabled();
  },
};
