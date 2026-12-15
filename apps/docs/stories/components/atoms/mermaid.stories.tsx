import type { Meta, StoryObj } from "@storybook/react-vite";
import { Mermaid } from "~/components/atoms/mermaid";

/**
 * Lazy-loads Mermaid and renders a diagram, showing the source text until the
 * library arrives.
 */
const meta = {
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
} satisfies Meta<typeof Mermaid>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Put directories before files so readers can scan the package structure. */
export const DirectoryTree: Story = {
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
};
