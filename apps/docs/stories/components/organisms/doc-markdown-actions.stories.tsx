import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";
import { DocMarkdownActions } from "~/components/organisms/doc-markdown-actions";

/** Offer the current guide as Markdown for a reader or coding agent. */
const meta = {
  title: "organisms/DocMarkdownActions",
  component: DocMarkdownActions,
  parameters: { layout: "padded", controls: { disable: true } },
  // A data URL exercises the reader without contacting the docs server.
  args: {
    href: "data:text/markdown;charset=utf-8,%23%20Build%20your%20first%20project",
  },
} satisfies Meta<typeof DocMarkdownActions>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Readers can view the same source that the copy button puts on the clipboard. */
export const Default: Story = {
  play: async ({ args, canvas }) => {
    await expect(
      canvas.getByRole("link", { name: "View Markdown" }),
    ).toHaveAttribute("href", args.href);
  },
};

/** Use an isolated clipboard so the test never overwrites a reader’s clipboard. */
export const ShouldCopyMarkdown: Story = {
  tags: ["!dev", "!autodocs"],
  play: async ({ canvasElement, canvas }) => {
    const user = userEvent.setup({ document: canvasElement.ownerDocument });
    await user.click(canvas.getByRole("button", { name: "Copy Markdown" }));
    await expect(
      await canvas.findByRole("button", { name: "Copied" }),
    ).toBeVisible();
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Page Markdown copied",
    );
    await expect(navigator.clipboard.readText()).resolves.toBe(
      "# Build your first project",
    );
  },
};

/** When the response is HTML, keep the fallback link available and offer a retry. */
export const ShouldRejectHtml: Story = {
  tags: ["!dev", "!autodocs"],
  args: { href: "data:text/html,%3Cp%3EUnavailable%3C%2Fp%3E" },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Copy Markdown" }),
    );
    await expect(
      await canvas.findByRole("button", { name: "Try copying again" }),
    ).toBeEnabled();
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Could not copy Markdown",
    );
    await expect(
      canvas.getByRole("link", { name: "View Markdown" }),
    ).toBeVisible();
  },
};
