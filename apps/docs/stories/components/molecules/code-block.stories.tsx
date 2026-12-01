import type { Meta, StoryObj } from "@storybook/react-vite";
import { CodeBlock } from "~/components/molecules/code-block";

/**
 * The `pre` used by MDX prose: a bordered code surface with a copy button
 * that appears on hover or focus.
 */
const meta = {
  title: "molecules/CodeBlock",
  component: CodeBlock,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    children: `import { Effect } from "effect";

const program = Effect.log("Hello, Stack Effect");

Effect.runFork(program);`,
  },
} satisfies Meta<typeof CodeBlock>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Command: Story = {
  args: { children: "bunx stack-effect@latest init my-app --yes" },
};
