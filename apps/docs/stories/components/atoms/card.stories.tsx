import type { Meta, StoryObj } from "@storybook/react-vite";
import { Card } from "~/components/atoms/card";

/** Use a padded card for a self-contained summary. Choose an article when it can stand alone. */
const meta = {
  title: "atoms/Card",
  component: Card,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof Card>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Set `render` to keep the card styling on a semantic article. */
export const Default: Story = {
  args: { variant: "padded" },
  render: (args) => (
    <Card {...args} className="max-w-sm" render={<article />}>
      <h2 className="font-heading font-semibold">Build output</h2>
      <p className="text-sm">The build produced three files.</p>
    </Card>
  ),
};
