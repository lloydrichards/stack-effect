import type { Meta, StoryObj } from "@storybook/react-vite";
import { CodeBlock } from "~/components/molecules/code-block";
import { CodeExample } from "~/components/molecules/code-example";

/**
 * Groups related code blocks in MDX, either stacked as one joined surface or
 * side by side from the `md` breakpoint.
 */
const meta = {
  title: "molecules/CodeExample",
  component: CodeExample,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    children: (
      <>
        <CodeBlock>bunx stack-effect@latest add</CodeBlock>
        <CodeBlock>{`✔ Added server/api
✔ Updated stack.effect.json`}</CodeBlock>
      </>
    ),
  },
} satisfies Meta<typeof CodeExample>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Stacked: Story = {};

export const SideBySide: Story = {
  args: { layout: "side-by-side" },
};
