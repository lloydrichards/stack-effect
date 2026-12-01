import type { Meta, StoryObj } from "@storybook/react-vite";
import { CopyButton } from "~/components/copy-button";

/**
 * Icon button that copies a value to the clipboard. It positions itself in the
 * top-right corner of its nearest relative parent, as `CodeBlock` uses it.
 */
const meta = {
  title: "components/CopyButton",
  component: CopyButton,
  tags: ["autodocs"],
  args: {
    getValue: () => "bunx stack-effect@latest init my-app",
  },
  decorators: (Story) => (
    <div className="relative h-24 w-80 rounded-sm border border-code-block-border bg-code-block">
      <Story />
    </div>
  ),
} satisfies Meta<typeof CopyButton>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
