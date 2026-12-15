import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { BlueprintWorkbench } from "~/components/blueprint-workbench";

/**
 * Choose a recipe and step through a dry run without writing files.
 * Open [Apply preview](./?path=/story/components-blueprint-workbench--preview)
 * or [Finalize](./?path=/story/components-blueprint-workbench--finalize) in Canvas
 * to replay the steps for a different recipe.
 */
const meta = {
  title: "organisms/BlueprintWorkbench",
  id: "components-blueprint-workbench",
  component: BlueprintWorkbench,
  parameters: { layout: "padded" },
} satisfies Meta<typeof BlueprintWorkbench>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Start by comparing the commands for each recipe. */
export const Selection: Story = {};

/** Review the files a new MCP server would create. */
export const Preview: Story = {
  tags: ["!autodocs", "!manifest"],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /MCP Server/ }));
    await userEvent.click(
      canvas.getByRole("button", { name: /Apply preview/ }),
    );
    await expect(
      canvas.getByLabelText("stack-effect · apply preview output"),
    ).toHaveTextContent("server-mcp");
  },
};

/** Review setup commands before opening the CLI Ask recipe in Builder. */
export const Finalize: Story = {
  tags: ["!autodocs", "!manifest"],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /CLI Ask/ }));
    await userEvent.click(canvas.getByRole("button", { name: /Finalize/ }));
    const link = canvas.getByRole("link", { name: "Open in Builder" });
    await expect(link).toHaveAttribute(
      "href",
      expect.stringContaining(
        "/builder?name=demo-ask&target=cli%2Fapp%3Acli-command-chat-ask&no-git=",
      ),
    );
  },
};
