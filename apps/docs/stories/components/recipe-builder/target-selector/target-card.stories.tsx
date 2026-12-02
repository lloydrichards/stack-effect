import { Accordion } from "@base-ui/react/accordion";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { TargetCard } from "~/components/recipe-builder/target-selector/target-card";

const meta = {
  title: "recipe-builder/TargetCard",
  component: TargetCard,
  tags: ["!autodocs"],
  parameters: { layout: "padded" },
  args: {
    kind: "package",
    title: "Shared package",
    displayName: "domain",
    path: "packages/domain",
  },
  argTypes: { triggerRef: { table: { disable: true } } },
  render: (args) => (
    <Accordion.Root
      render={<ul aria-label="Selected targets" />}
      className="border-y"
    >
      <Accordion.Item render={<li />} value="domain">
        <TargetCard {...args} />
        <Accordion.Panel className="mb-4 border-l-2 border-primary/40 pl-4">
          <p className="py-2 text-sm text-muted-foreground">
            No optional modules for this target.
          </p>
        </Accordion.Panel>
      </Accordion.Item>
    </Accordion.Root>
  ),
} satisfies Meta<typeof TargetCard>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Identify the target and its directory before opening its modules. */
export const Default: Story = {};

/** Show which module included a target automatically. */
export const IncludedAutomatically: Story = {
  args: {
    origin: "Included by HTTP API Client in client-react/web",
  },
};
