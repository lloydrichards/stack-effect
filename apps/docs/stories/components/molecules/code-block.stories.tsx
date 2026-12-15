import { MDXProvider } from "@mdx-js/react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";
import { buttonVariants } from "~/components/atoms/button";
import { CodeSurfaceFooter } from "~/components/atoms/code-surface";
import {
  CodeBlock,
  CodeBlockContent,
  CodeBlockCopyButton,
} from "~/components/molecules/code-block";
import { proseComponents } from "~/components/prose-components";
import { docsOrigin } from "~/lib/docs-manifest";
import CodeBlockDiffExample from "./__fixtures__/code-block-diff.mdx";
import diffSource from "./__fixtures__/code-block-diff.mdx?raw";
import CodeBlockExample from "./__fixtures__/code-block.mdx";
import codeSource from "./__fixtures__/code-block.mdx?raw";

/**
 * Put code in CodeBlockContent. Place CodeBlockCopyButton beside the content
 * for a floating icon, or in CodeSurfaceFooter alongside a related action.
 */
const meta = {
  title: "molecules/CodeBlock",
  component: CodeBlock,
  args: { children: "export const port = 9000;" },
  argTypes: { children: { control: "text" } },
  render: ({ children }) => (
    <CodeBlock>
      <CodeBlockContent>
        <code>{children}</code>
      </CodeBlockContent>
      <CodeBlockCopyButton />
    </CodeBlock>
  ),
  parameters: { layout: "padded", controls: { include: ["children"] } },
} satisfies Meta<typeof CodeBlock>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Place the copy action next to the code so it copies only the snippet. */
export const Default: Story = {};

/** A language tag on an MDX fence enables syntax highlighting. */
export const Highlighted: Story = {
  tags: ["!manifest"],
  parameters: { docs: { source: { language: "mdx", code: codeSource } } },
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

/** Use a single line for a short shell command. */
export const Command: Story = {
  args: { children: "bunx stack-effect@latest init my-app --yes" },
};

/** Keep the command and its actions visible together on narrow screens. */
export const WithFooter: Story = {
  args: { children: "bunx stack-effect@latest init my-app --yes\ncd my-app" },
  render: ({ children }) => (
    <CodeBlock>
      <CodeBlockContent wrap>
        <code>{children}</code>
      </CodeBlockContent>
      <CodeSurfaceFooter>
        <CodeBlockCopyButton label="Copy commands" />
        <a
          href={`${docsOrigin}/reference/cli/init`}
          className={buttonVariants({ size: "sm" })}
        >
          Read the init reference
        </a>
      </CodeSurfaceFooter>
    </CodeBlock>
  ),
};

export const ShouldCopyCommands: Story = {
  ...WithFooter,
  tags: ["!dev", "!autodocs"],
  play: async ({ args, canvas, canvasElement }) => {
    const user = userEvent.setup({ document: canvasElement.ownerDocument });
    const copy = canvas.getByRole("button", { name: "Copy commands" });
    await user.click(copy);
    await canvas.findByRole("button", { name: "Copy commands (copied)" });
    await expect(
      copy.ownerDocument.defaultView?.navigator.clipboard.readText(),
    ).resolves.toBe(args.children);
    await user.tab();
    await expect(
      canvas.getByRole("link", { name: "Read the init reference" }),
    ).toHaveFocus();
  },
};

/** A numbered MDX snippet with additions and removals in a separate gutter. */
export const NumberedDiff: Story = {
  tags: ["!manifest"],
  parameters: { docs: { source: { language: "mdx", code: diffSource } } },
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
  },
};

export const ShouldCopyDiff: Story = {
  ...NumberedDiff,
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, canvasElement }) => {
    const user = userEvent.setup({ document: canvasElement.ownerDocument });

    await user.click(canvas.getByRole("button", { name: "Copy code" }));
    await canvas.findByRole("button", { name: "Code copied" });
    await expect(
      canvasElement.ownerDocument.defaultView?.navigator.clipboard.readText(),
    ).resolves.toBe(
      "export const config = {\n  port: 3000, \n  port: 8080, \n};",
    );
  },
};
