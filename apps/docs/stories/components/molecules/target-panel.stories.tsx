import { Accordion } from "@base-ui/react/accordion";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "~/components/atoms/button";
import {
  TargetPanel,
  TargetPanelContent,
} from "~/components/molecules/target-panel";

const meta = {
  title: "molecules/TargetPanel",
  component: TargetPanel,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: { id: "web" },
} satisfies Meta<typeof TargetPanel>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Compose the target panel with an accordion trigger and configuration content. */
export const Default: Story = {
  render: (args) => {
    const id = args.id ?? "web";

    return (
      <Accordion.Root defaultValue={[id]} render={<ul />}>
        <TargetPanel {...args} id={id}>
          <Accordion.Header>
            <Accordion.Trigger render={<Button variant="ghost" />}>
              Configure web
            </Accordion.Trigger>
          </Accordion.Header>
          <TargetPanelContent>
            <p className="text-sm">Generate the client in apps/web.</p>
          </TargetPanelContent>
        </TargetPanel>
      </Accordion.Root>
    );
  },
};
