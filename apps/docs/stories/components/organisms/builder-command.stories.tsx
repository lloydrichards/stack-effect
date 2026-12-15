import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";
import { withDocProse } from "../../../.storybook/with-doc-prose";
import Cafe from "./__fixtures__/cafe.mdx";
import cafeSource from "./__fixtures__/cafe.mdx?raw";
import Greeting from "./__fixtures__/greeting.mdx";
import greetingSource from "./__fixtures__/greeting.mdx?raw";

/** Preview a create command, copy it, or open its recipe in Builder. */
const meta = {
  title: "organisms/BuilderCommand",
  // The manifest would show private fixture imports instead of the authored MDX.
  tags: ["!manifest"],
  parameters: { layout: "padded", controls: { disable: true } },
  decorators: [withDocProse],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

/** Preview the files without creating a project. */
export const Default: Story = {
  name: "Preview the CAFE starter",
  parameters: { docs: { source: { language: "mdx", code: cafeSource } } },
  render: () => <Cafe />,
};

/** Reuse one local recipe for the command and its Explorer selection. */
export const SharedRecipe: Story = {
  name: "Greeting from a local recipe",
  parameters: { docs: { source: { language: "mdx", code: greetingSource } } },
  render: () => <Greeting />,
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(/npx stack-effect@latest create hello/),
    ).toHaveTextContent("--show-files");

    for (const name of ["Open in Builder", "Open in Explorer"]) {
      const link = canvas.getByRole("link", { name });
      await expect(link).toHaveAttribute(
        "href",
        expect.stringContaining("greeting.json"),
      );
    }
  },
};

/** Copy into an isolated clipboard and check the next keyboard destination. */
export const ShouldCopyCommand: Story = {
  ...Default,
  name: "Copy the CAFE command",
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas }) => {
    const copy = canvas.getByRole("button", { name: "Copy command" });
    const user = userEvent.setup({ document: copy.ownerDocument });
    await user.click(copy);
    await canvas.findByRole("button", { name: "Copy command (copied)" });
    await expect(
      copy.ownerDocument.defaultView?.navigator.clipboard.readText(),
    ).resolves.toBe(
      "bunx stack-effect@latest create application \\\n  --dry-run \\\n  --target workspace/root:workspace-alchemy-cafe",
    );
    await user.tab();
    await expect(
      canvas.getByRole("link", { name: "Open in Builder" }),
    ).toHaveFocus();
  },
};
