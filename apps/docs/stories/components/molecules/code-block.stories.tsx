import { MDXProvider } from "@mdx-js/react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";
import { CodeBlock } from "~/components/molecules/code-block";
import { proseComponents } from "~/components/prose-components";
import CodeBlockDiffExample from "./__fixtures__/code-block-diff.mdx";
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
    const surface = keyword.closest("pre");
    const copyButton = canvas.getByRole("button", { name: "Copy code" });

    if (!surface) throw new Error("Expected the MDX code surface");

    await expect(keyword).toBeVisible();
    await expect(moduleName).toBeVisible();
    await expect(keyword).not.toHaveStyle({
      color: getComputedStyle(moduleName).color,
    });
    await expect(surface).toHaveStyle({ overflowX: "auto" });

    const codeBounds = surface.getBoundingClientRect();
    const copyBounds = copyButton.getBoundingClientRect();

    await expect(copyBounds.bottom).toBeLessThanOrEqual(codeBounds.bottom);
    await expect(copyBounds.right).toBeLessThanOrEqual(codeBounds.right);
  },
};

export const Command: Story = {
  args: { children: "bunx stack-effect@latest init my-app --yes" },
};

/** A numbered MDX snippet with additions and removals in a separate gutter. */
export const NumberedDiff: Story = {
  args: { children: null },
  argTypes: { children: { control: false } },
  render: () => (
    <MDXProvider components={proseComponents}>
      <CodeBlockDiffExample />
    </MDXProvider>
  ),
  play: async ({ canvas }) => {
    const removed = canvas.getByText("3000").closest("[data-line]");
    const added = canvas.getByText("8080").closest("[data-line]");

    if (!added || !removed) throw new Error("Expected both diff lines");

    await expect(getComputedStyle(removed, "::before").content).toBe('"-"');
    await expect(getComputedStyle(added, "::before").content).toBe('"+"');
    await expect(getComputedStyle(removed).backgroundColor).not.toBe(
      "rgba(0, 0, 0, 0)",
    );
    await expect(getComputedStyle(added).backgroundColor).not.toBe(
      "rgba(0, 0, 0, 0)",
    );
    await expect(getComputedStyle(removed, "::after").content).toContain(
      "counter(line)",
    );
    await expect(getComputedStyle(added, "::after").content).toContain(
      "counter(line)",
    );

    const user = userEvent.setup({ document: added.ownerDocument });
    await user.click(canvas.getByRole("button", { name: "Copy code" }));
    await canvas.findByRole("button", { name: "Code copied" });
    await expect(
      added.ownerDocument.defaultView?.navigator.clipboard.readText(),
    ).resolves.toBe(
      "export const config = {\n  port: 3000, \n  port: 8080, \n};",
    );
  },
};
