import type { Meta, StoryObj } from "@storybook/react-vite";
import { Folder, Lock } from "lucide-react";
import { InlineMetadata } from "~/components/atoms/inline-metadata";

/** Pair a short path or a dependency explanation with a target. */
const meta = {
  title: "atoms/InlineMetadata",
  component: InlineMetadata,
  args: { children: "apps/web" },
  parameters: { controls: { include: ["children"] } },
  decorators: [
    (Story) => (
      <div className="max-w-56">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof InlineMetadata>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Keep a short path on one line beside its folder icon. */
export const Default: Story = {
  render: (args) => (
    <InlineMetadata {...args}>
      <Folder data-icon="inline-start" aria-hidden="true" />
      {args.children}
    </InlineMetadata>
  ),
};

/** Let longer explanations wrap when the target panel gets narrow. */
export const Explanation: Story = {
  args: {
    variant: "text",
    children: "Required by the HTTP API client in apps/web.",
  },
  render: (args) => (
    <InlineMetadata {...args}>
      <Lock data-icon="inline-start" aria-hidden="true" />
      {args.children}
    </InlineMetadata>
  ),
};
