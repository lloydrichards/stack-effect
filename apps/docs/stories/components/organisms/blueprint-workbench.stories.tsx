import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { BlueprintWorkbench } from "~/components/blueprint-workbench";

const meta = {
  title: "organisms/BlueprintWorkbench",
  id: "components-blueprint-workbench",
  component: BlueprintWorkbench,
  parameters: { layout: "padded" },
} satisfies Meta<typeof BlueprintWorkbench>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Selection: Story = {};

export const Preview: Story = {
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

export const Finalize: Story = {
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
