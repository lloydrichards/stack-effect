import { Bold, Italic, Underline } from "lucide-react";
import { expect } from "storybook/test";
import { ToggleGroup, ToggleGroupItem } from "~/components/atoms/toggle-group";
import preview from "../../../.storybook/preview";

/**
 * A set of two-state buttons that can be toggled on or off.
 */
const meta = preview.meta({
  id: "ui-base-togglegroup",
  title: "atoms/ToggleGroup",
  component: ToggleGroup,
  tags: ["autodocs"],
  argTypes: {
    multiple: {
      options: [true, false],
      control: { type: "radio" },
    },
  },
  args: {
    variant: "default",
    size: "default",
    multiple: true,
    disabled: false,
  },
  render: (args) => (
    <ToggleGroup {...args}>
      <ToggleGroupItem value="bold" aria-label="Toggle bold">
        <Bold className="h-4 w-4" />
      </ToggleGroupItem>
      <ToggleGroupItem value="italic" aria-label="Toggle italic">
        <Italic className="h-4 w-4" />
      </ToggleGroupItem>
      <ToggleGroupItem value="underline" aria-label="Toggle underline">
        <Underline className="h-4 w-4" />
      </ToggleGroupItem>
    </ToggleGroup>
  ),
  parameters: {
    layout: "centered",
  },
});

/**
 * Select multiple formatting options at once.
 */
export const Default = meta.story({});

/**
 * Use an outline to separate the group from adjacent controls.
 */
export const Outline = meta.story({
  args: {
    variant: "outline",
  },
});

/**
 * Set `multiple={false}` when choosing one option should clear the previous selection.
 */
export const Single = meta.story({
  args: {
    multiple: false,
  },
});

/**
 * Use the `sm` size for a compact version of the button group, featuring
 * smaller buttons for spaces with limited real estate.
 */
export const Small = meta.story({
  args: {
    size: "sm",
  },
});

/**
 * Use the `lg` size for a more prominent version of the button group, featuring
 * larger buttons for emphasis.
 */
export const Large = meta.story({
  args: {
    size: "lg",
  },
});

/**
 * Add the `disabled` prop to a button to prevent interactions.
 */
export const Disabled = meta.story({
  args: {
    disabled: true,
  },
});

export const ShouldReplaceSingleSelection = Single.extend({
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, userEvent }) => {
    const bold = canvas.getByRole("button", { name: "Toggle bold" });
    const italic = canvas.getByRole("button", { name: "Toggle italic" });
    await userEvent.click(bold);
    await expect(bold).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(italic);
    await expect(italic).toHaveAttribute("aria-pressed", "true");
    await expect(bold).toHaveAttribute("aria-pressed", "false");
  },
});
