import type { Meta, StoryObj } from "@storybook/react-vite";
import { useSelector } from "@tanstack/react-form";
import { Schema } from "effect";
import { expect, fn, userEvent } from "storybook/test";
import { ProjectName } from "~/components/recipe-builder/form";
import { ProjectSetup } from "~/components/recipe-builder/project-setup";
import { useRecipeBuilderFormContext } from "~/components/recipe-builder/recipe-builder-context";
import { BuilderStoryState } from "../../../test/components/recipe-builder/builder-story-fixture";

const meta = {
  title: "recipe-builder/ProjectSetup",
  component: ProjectSetup,
  tags: ["!autodocs"],
  parameters: { layout: "padded" },
  args: { canContinue: true, onContinue: fn() },
  decorators: (Story) => (
    <BuilderStoryState>
      <Story />
    </BuilderStoryState>
  ),
  render: function Render(args) {
    const form = useRecipeBuilderFormContext();
    const canContinue = useSelector(form.store, (state) =>
      Schema.is(ProjectName)(state.values.config.name),
    );
    return <ProjectSetup {...args} canContinue={canContinue} />;
  },
} satisfies Meta<typeof ProjectSetup>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Show the default tooling for a new Bun project. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("combobox", { name: "Monorepo" }),
    ).toHaveTextContent("Vite+");
    await expect(
      canvas.queryByText(/is unavailable\. Choose another option\./),
    ).not.toBeInTheDocument();
  },
};

/** Selecting Node reveals the package manager next to the other setup fields. */
export const NodePackageManager: Story = {
  name: "Choose a Node package manager",
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Node" }));
    await expect(
      canvas.getByRole("combobox", { name: "Package manager" }),
    ).toBeVisible();
  },
};
