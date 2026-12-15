import { Card } from "~/components/atoms/card";
import preview from "../../../.storybook/preview";

/** Use a padded card for a self-contained summary. Choose an article when it can stand alone. */
const meta = preview.meta({
  title: "atoms/Card",
  component: Card,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
});

/** Set `render` to keep the card styling on a semantic article. */
export const Default = meta.story({
  args: { variant: "padded" },
  render: (args) => (
    <Card {...args} className="max-w-sm" render={<article />}>
      <h2 className="font-heading font-semibold">Build output</h2>
      <p className="text-sm">The build produced three files.</p>
    </Card>
  ),
});
