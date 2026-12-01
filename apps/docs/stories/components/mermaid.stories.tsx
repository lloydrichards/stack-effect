import type { Meta, StoryObj } from "@storybook/react-vite";
import { Mermaid } from "~/components/mermaid";

/**
 * Lazy-loads Mermaid and renders a diagram, showing the source text until the
 * library arrives.
 */
const meta = {
  title: "components/Mermaid",
  component: Mermaid,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    chart: `flowchart LR
  Selection --> Blueprint --> Plan --> Apply --> Finalize`,
  },
} satisfies Meta<typeof Mermaid>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
