import { Accordion } from "@base-ui/react/accordion";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Button } from "~/components/atoms/button";
import {
  TargetPanel,
  TargetPanelContent,
} from "~/components/molecules/target-panel";

/** Place each target in an accordion item. Use the target ID as its value and put the trigger inside the header. */
const meta = {
  title: "molecules/TargetPanel",
  component: TargetPanel,
  parameters: { layout: "padded", controls: { include: ["id"] } },
  args: { id: "web" },
} satisfies Meta<typeof TargetPanel>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Include the target ID in defaultValue to open its configuration on first render. */
export const Default: Story = {
  render: (args) => (
    <Accordion.Root key={args.id} defaultValue={[args.id]} render={<ul />}>
      <TargetPanel {...args}>
        <Accordion.Header>
          <Accordion.Trigger render={<Button variant="ghost" />}>
            Configure {args.id}
          </Accordion.Trigger>
        </Accordion.Header>
        <TargetPanelContent>
          <p className="text-sm">Generate the client in apps/{args.id}.</p>
        </TargetPanelContent>
      </TargetPanel>
    </Accordion.Root>
  ),
  play: async ({ args, canvas, userEvent }) => {
    const trigger = canvas.getByRole("button", {
      name: `Configure ${args.id}`,
    });

    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(trigger);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await userEvent.keyboard("{Enter}");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(
      canvas.getByText(`Generate the client in apps/${args.id}.`),
    ).toBeVisible();
  },
};
