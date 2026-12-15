import { expect } from "storybook/test";
import { Mermaid } from "~/components/atoms/mermaid";
import preview from "../../../.storybook/preview";

/**
 * Lazy-loads Mermaid and renders a diagram, showing the source text until the
 * library arrives.
 */
const meta = preview.meta({
  id: "ui-mermaid",
  title: "atoms/Mermaid",
  component: Mermaid,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    chart: `flowchart LR
  accTitle: From target selection to a generated project
  Selection --> Blueprint --> Plan --> Apply --> Finalize`,
  },
});

export const Default = meta.story({
  play: async ({ canvas }) => {
    const finalize = await canvas.findByText(
      "Finalize",
      { selector: "svg *" },
      { timeout: 10_000 },
    );

    await expect(finalize).toBeVisible();
  },
});

/** Put directories before files so readers can scan the package structure. */
export const DirectoryTree = meta.story({
  args: {
    chart: `treeView-beta
    packages/
        sdk/
            scripts/
                clean.mjs
            src/
                index.ts
            package.json`,
  },
});
