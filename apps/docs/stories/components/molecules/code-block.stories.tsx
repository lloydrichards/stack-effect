import { MDXProvider } from "@mdx-js/react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { CodeBlock } from "~/components/molecules/code-block";
import { proseComponents } from "~/components/prose-components";
import CodeBlockExample from "./__fixtures__/code-block.mdx";

/**
 * The `pre` used by MDX prose: a bordered code surface with a copy button
 * that appears on hover or focus.
 */
const meta = {
  title: "molecules/CodeBlock",
  component: CodeBlock,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof CodeBlock>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { children: null },
  argTypes: { children: { control: false } },
  render: () => (
    <MDXProvider components={proseComponents}>
      <CodeBlockExample />
    </MDXProvider>
  ),
  play: async ({ canvas }) => {
    const keyword = canvas.getByText("import", { exact: true });
    const moduleName = canvas.getByText('"effect"', { exact: true });

    await expect(keyword).toBeVisible();
    await expect(moduleName).toBeVisible();
    await expect(keyword).not.toHaveStyle({
      color: getComputedStyle(moduleName).color,
    });
  },
};

export const Command: Story = {
  args: { children: "bunx stack-effect@latest init my-app --yes" },
};
