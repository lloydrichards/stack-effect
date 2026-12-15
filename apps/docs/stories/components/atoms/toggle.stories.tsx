import { Bold, Italic } from "lucide-react";
import { expect } from "storybook/test";
import { Toggle } from "~/components/atoms/toggle";
import preview from "../../../.storybook/preview";

/**
 * A two-state button that can be either on or off.
 */
const meta = preview.meta({
  id: "ui-base-toggle",
  title: "atoms/Toggle",
  component: Toggle,
  tags: ["autodocs"],
  argTypes: {
    children: {
      control: false,
    },
  },
  args: {
    children: <Bold className="h-4 w-4" />,
    "aria-label": "Toggle bold",
  },
  parameters: {
    layout: "centered",
  },
});

/**
 * Give an icon-only toggle an accessible name.
 */
export const Default = meta.story({});

/**
 * Use an outline to show the button boundary while the toggle is off.
 */
export const Outline = meta.story({
  args: {
    variant: "outline",
    children: <Italic className="h-4 w-4" />,
    "aria-label": "Toggle italic",
  },
});

/**
 * Add a visible label when the icon alone could be unclear.
 */
export const WithText = Outline.extend({
  render: (args) => (
    <Toggle {...args}>
      <Italic className="mr-2 h-4 w-4" />
      Italic
    </Toggle>
  ),
});

/**
 * Use a small toggle in a compact toolbar.
 */
export const Small = meta.story({
  args: {
    size: "sm",
  },
});

/**
 * Use a large toggle for a larger touch target.
 */
export const Large = meta.story({
  args: {
    size: "lg",
  },
});

/**
 * Add the `disabled` prop to prevent interactions with the toggle.
 */
export const Disabled = meta.story({
  args: {
    disabled: true,
  },
});

/**
 * Use the `tile` variant for option grids inside a divided `FieldGroup`.
 */
export const Tile = meta.story({
  args: {
    variant: "tile",
    className: "min-h-11 w-40",
    children: "Git repository",
    "aria-label": undefined,
  },
});

export const ShouldToggleWithSpace = meta.story({
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, userEvent }) => {
    const bold = canvas.getByRole("button", { name: "Toggle bold" });
    await userEvent.tab();
    await expect(bold).toHaveFocus();
    await expect(bold).toHaveAttribute("aria-pressed", "false");
    await userEvent.keyboard(" ");
    await expect(bold).toHaveAttribute("aria-pressed", "true");
  },
});
