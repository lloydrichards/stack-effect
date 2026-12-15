import { expect, userEvent } from "storybook/test";
import { DocMarkdownActions } from "~/components/organisms/doc-markdown-actions";
import preview from "../../../.storybook/preview";
import guide from "./__fixtures__/guide.md?url&no-inline";

/** Offer the current guide as Markdown for a reader or coding agent. */
const meta = preview.meta({
  title: "organisms/DocMarkdownActions",
  component: DocMarkdownActions,
  parameters: { layout: "padded", controls: { disable: true } },
  args: { href: guide },
});

/** Readers can view the same source that the copy button puts on the clipboard. */
export const Default = meta.story({
  play: async ({ args, canvas }) => {
    const link = canvas.getByRole("link", { name: "View Markdown" });
    await expect(link).toHaveAttribute("href", args.href);
    const url = new URL(args.href, window.location.href);
    await expect(url.origin).toBe(window.location.origin);
    await expect((await fetch(url)).text()).resolves.toBe(
      "# Build your first project\n",
    );
  },
});

/** Use an isolated clipboard so the test never overwrites a reader’s clipboard. */
export const ShouldCopyMarkdown = meta.story({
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
      "# Build your first project\n",
    );
  },
});

/** When the response is HTML, keep the fallback link available and offer a retry. */
export const ShouldRejectHtml = meta.story({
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
});
