import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { Button } from "~/components/atoms/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "~/components/atoms/sheet";

/**
 * Keep the current page in view while a side panel shows workspace details.
 */
const meta = {
  id: "ui-base-sheet",
  title: "atoms/Sheet",
  component: SheetContent,
  tags: ["autodocs"],
  argTypes: {
    showCloseButton: { control: "boolean" },
    side: {
      options: ["top", "bottom", "left", "right"],
      control: {
        type: "radio",
      },
    },
  },
  args: {
    side: "right",
    showCloseButton: true,
  },
  render: (args) => (
    <Sheet>
      <SheetTrigger render={<Button variant="outline" />}>Open</SheetTrigger>
      <SheetContent {...args}>
        <SheetHeader>
          <SheetTitle>Workspace details</SheetTitle>
          <SheetDescription>Changes are saved automatically.</SheetDescription>
        </SheetHeader>
        <SheetFooter>
          <SheetClose render={<Button variant="outline" />}>Done</SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  ),
  parameters: {
    layout: "centered",
  },
} satisfies Meta<typeof SheetContent>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Open workspace details from the right edge.
 */
export const Default: Story = {};

/** Hide the built-in close icon when the footer provides a dismissal action. */
export const WithoutCloseButton: Story = {
  name: "Without Close Button",
  args: { showCloseButton: false },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const canvasBody = within(canvasElement.ownerDocument.body);
    const trigger = canvas.getByRole("button", { name: "Open" });
    await userEvent.click(trigger);

    const sheet = await canvasBody.findByRole("dialog", {
      name: "Workspace details",
    });

    await expect(
      within(sheet).queryByRole("button", { name: "Close" }),
    ).not.toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole("button", { name: "Done" }));
    await waitFor(async () => {
      await expect(sheet).not.toBeInTheDocument();
      await expect(trigger).toHaveFocus();
    });
  },
};

export const ShouldOpenCloseWithClose: Story = {
  name: "when clicking Close icon, should close the sheet",
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, canvasElement, step, userEvent }) => {
    const canvasBody = within(canvasElement.ownerDocument.body);

    await step("open the sheet", async () => {
      await userEvent.click(canvas.getByRole("button", { name: "Open" }));
      const sheet = await canvasBody.findByRole("dialog");
      await waitFor(() => expect(sheet).toBeVisible());
    });

    await step("close the sheet", async () => {
      await userEvent.click(
        await canvasBody.findByRole("button", { name: /close/i }),
      );
      await waitFor(() =>
        expect(canvasBody.queryByRole("dialog")).not.toBeInTheDocument(),
      );
    });
  },
};
