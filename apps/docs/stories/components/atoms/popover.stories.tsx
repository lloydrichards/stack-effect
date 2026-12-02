import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Button } from "~/components/atoms/button";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "~/components/atoms/popover";
import renderSources from "./popover.stories.tsx?story-renders";

/**
 * Displays rich content in a portal, triggered by a button.
 */
const meta = {
  id: "ui-base-popover",
  title: "atoms/Popover",
  component: Popover,
  tags: ["autodocs"],
  render: function RenderPopover(args) {
    return (
      <Popover {...args}>
        <PopoverTrigger render={<Button variant="outline" />}>
          Open popover
        </PopoverTrigger>
        <PopoverContent>
          <PopoverHeader>
            <PopoverTitle>Repository visibility</PopoverTitle>
            <PopoverDescription>
              Only members of your workspace can access this repository.
            </PopoverDescription>
          </PopoverHeader>
        </PopoverContent>
      </Popover>
    );
  },
  parameters: {
    layout: "centered",
    docs: { source: { code: renderSources["RenderPopover"] } },
  },
} satisfies Meta<typeof Popover>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const ShouldOpenClose: Story = {
  name: "Open and close from the trigger",
  tags: ["!dev", "!autodocs"],
  play: async ({ canvasElement, step }) => {
    const canvasBody = within(canvasElement.ownerDocument.body);

    await step("click the trigger to open the popover", async () => {
      await userEvent.click(
        await canvasBody.findByRole("button", { name: /open/i }),
      );
      await expect(await canvasBody.findByRole("dialog")).toBeInTheDocument();
    });

    await step("click the trigger to close the popover", async () => {
      await userEvent.click(
        await canvasBody.findByRole("button", { name: /open/i }),
      );
      await waitFor(() =>
        expect(canvasBody.queryByRole("dialog")).not.toBeInTheDocument(),
      );
    });
  },
};
