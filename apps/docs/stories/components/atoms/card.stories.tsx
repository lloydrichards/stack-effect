import type { Meta, StoryObj } from "@storybook/react-vite";
import { Card } from "~/components/atoms/card";

const meta = {
  title: "atoms/Card",
  component: Card,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof Card>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Use render to choose the card's element and content layout. */
export const Default: Story = {
  args: { variant: "padded" },
  render: (args) => (
    <Card {...args} className="max-w-sm" render={<article />}>
      <h2 className="font-heading font-semibold">Build output</h2>
      <p className="text-sm">The build produced three files.</p>
    </Card>
  ),
};
