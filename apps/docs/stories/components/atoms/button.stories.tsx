import type { Meta, StoryObj } from "@storybook/react-vite";
import { Mail } from "lucide-react";
import { expect, fn } from "storybook/test";
import { Button } from "~/components/atoms/button";
import { Spinner } from "~/components/atoms/spinner";

/**
 * Choose the button variant that matches the importance of the action.
 */
const meta = {
  id: "ui-base-button",
  title: "atoms/Button",
  component: Button,
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: "select",
      options: [
        "default",
        "destructive",
        "outline",
        "secondary",
        "ghost",
        "link",
        "ghost-destructive",
        "step",
      ],
    },
    size: {
      control: "select",
      options: ["default", "xs", "sm", "lg", "xl"],
      if: { arg: "variant", neq: "link" },
    },
    children: {
      control: "text",
    },
    disabled: {
      control: "boolean",
    },
  },
  parameters: {
    layout: "centered",
    docs: { source: { type: "dynamic" } },
  },
  args: {
    variant: "default",
    size: "default",
    children: "Save changes",
    disabled: false,
  },
} satisfies Meta<typeof Button>;

export default meta;

type Story = StoryObj<typeof meta>;

const iconOnlyControls = { controls: { exclude: ["children", "size"] } };

/**
 * Use the primary action for the next step on the page.
 */
export const Default: Story = {};

/**
 * Use the `outline` button to reduce emphasis on secondary actions, such as
 * canceling or dismissing a dialog.
 */
export const Outline: Story = {
  args: {
    variant: "outline",
  },
};

/**
 * Use the ghost variant for actions that need little visual emphasis.
 */
export const Ghost: Story = {
  args: {
    variant: "ghost",
  },
};

/**
 * Use `secondary` for an alternative to the primary action.
 */
export const Secondary: Story = {
  args: {
    variant: "secondary",
  },
};

/**
 * Use the destructive variant for an action that removes data.
 */
export const Destructive: Story = {
  args: {
    variant: "destructive",
    children: "Delete",
  },
};

/**
 * Use the link variant for a button with text-link styling.
 */
export const Link: Story = {
  args: {
    variant: "link",
  },
};

/**
 * Add the `disabled` prop to a button to prevent interactions and add a
 * loading indicator, such as a spinner, to signify an in-progress action.
 */
export const Loading: Story = {
  render: (args) => (
    <Button {...args}>
      <Spinner data-icon="inline-start" />
      {args.children}
    </Button>
  ),
  args: {
    ...Outline.args,
    children: "Saving",
    disabled: true,
  },
};

/**
 * Keep the action label visible when adding an icon.
 */
export const WithIcon: Story = {
  render: (args) => (
    <Button {...args}>
      <Mail data-icon="inline-start" aria-hidden="true" /> {args.children}
    </Button>
  ),
  args: {
    ...Secondary.args,
    children: "Sign in with email",
  },
};

/**
 * Use the `sm` size for a smaller button, suitable for interfaces needing
 * compact elements without sacrificing usability.
 */
export const Small: Story = {
  args: {
    size: "sm",
  },
};

/**
 * Use the `lg` size for a larger button, offering better visibility and
 * easier interaction for users.
 */
export const Large: Story = {
  args: {
    size: "lg",
  },
};

/**
 * Use the "icon" size for a button with only an icon.
 */
export const Icon: Story = {
  parameters: iconOnlyControls,
  args: {
    ...Secondary.args,
    size: "icon",
    "aria-label": "Open mail",
    children: <Mail aria-hidden="true" />,
  },
};

/**
 * Use the `icon-sm` size for a smaller icon-only button.
 */
export const IconSmall: Story = {
  parameters: iconOnlyControls,
  args: {
    variant: "secondary",
    size: "icon-sm",
    "aria-label": "Open mail",
    children: <Mail aria-hidden="true" />,
  },
};

/**
 * Use the `icon-lg` size for a larger icon-only button.
 */
export const IconLarge: Story = {
  parameters: iconOnlyControls,
  args: {
    variant: "secondary",
    size: "icon-lg",
    "aria-label": "Open mail",
    children: <Mail aria-hidden="true" />,
  },
};

/**
 * Add the `disabled` prop to prevent interactions with the button.
 */
export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button")).toBeDisabled();
  },
};

/**
 * Use `ghost-destructive` for a quiet remove action that turns destructive on hover.
 */
export const GhostDestructive: Story = {
  args: { variant: "ghost-destructive", size: "sm", children: "Remove" },
};

/**
 * Use `icon-responsive` for an action that shows only its icon on small screens and adds its label from `sm`.
 */
export const IconResponsive: Story = {
  parameters: iconOnlyControls,
  render: (args) => (
    <Button {...args} size="icon-responsive" aria-label="Sign in with email">
      <Mail data-icon="inline-start" aria-hidden="true" />
      <span className="hidden sm:inline">Sign in with email</span>
    </Button>
  ),
};

/**
 * Use `xl` for a page's primary step action.
 */
export const ExtraLarge: Story = {
  args: { size: "xl", children: "Continue" },
};

export const ShouldActivateWithKeyboard: Story = {
  tags: ["!dev", "!autodocs"],
  args: { onClick: fn() },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.tab();
    await expect(
      canvas.getByRole("button", { name: "Save changes" }),
    ).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(args.onClick).toHaveBeenCalledTimes(1);
  },
};
