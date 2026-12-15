import { Plus } from "lucide-react";
import { expect, waitFor, within } from "storybook/test";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "~/components/atoms/tooltip";
import preview from "../../../.storybook/preview";

/**
 * A popup that displays information related to an element when the element
 * receives keyboard focus or the mouse hovers over it.
 */
const meta = preview.meta({
  id: "ui-base-tooltip",
  title: "atoms/Tooltip",
  component: TooltipContent,
  tags: ["autodocs"],
  argTypes: {
    side: {
      options: ["top", "bottom", "left", "right"],
      control: {
        type: "radio",
      },
    },
    children: {
      control: "text",
    },
  },
  args: {
    side: "top",
    children: "Add to library",
  },
  parameters: {
    layout: "centered",
  },
  render: (args) => (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger>
          <Plus className="h-4 w-4" />
          <span className="sr-only">Add</span>
        </TooltipTrigger>
        <TooltipContent {...args} />
      </Tooltip>
    </TooltipProvider>
  ),
});

/**
 * The default form of the tooltip.
 */
export const Default = meta.story({});

/**
 * Use the `bottom` side to display the tooltip below the element.
 */
export const Bottom = meta.story({
  args: {
    side: "bottom",
  },
});

/**
 * Use the `left` side to display the tooltip to the left of the element.
 */
export const Left = meta.story({
  args: {
    side: "left",
  },
});

/**
 * Use the `right` side to display the tooltip to the right of the element.
 */
export const Right = meta.story({
  args: {
    side: "right",
  },
});

export const ShouldShowOnHover = meta.story({
  name: "Show a hint while the pointer is over the trigger",
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    const trigger = canvas.getByRole("button", { name: "Add" });
    await userEvent.hover(trigger);
    const tooltip = await body.findByText("Add to library");
    await waitFor(() => expect(tooltip).toBeVisible());
    await userEvent.unhover(trigger);
    await waitFor(() => expect(tooltip).not.toBeInTheDocument());
  },
});
