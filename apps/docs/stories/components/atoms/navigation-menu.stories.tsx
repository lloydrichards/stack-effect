import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
  navigationMenuTriggerStyle,
} from "~/components/atoms/navigation-menu";

/**
 * Group related guides under a trigger and keep primary destinations visible.
 */
const meta = {
  id: "ui-base-navigationmenu",
  title: "atoms/NavigationMenu",
  component: NavigationMenu,
  tags: ["autodocs"],
  render: (args) => (
    <NavigationMenu aria-label="Documentation" {...args}>
      <NavigationMenuList>
        <NavigationMenuItem>
          <NavigationMenuLink
            className={navigationMenuTriggerStyle()}
            href="https://stack-effect.lloydrichards.dev/docs"
          >
            Overview
          </NavigationMenuLink>
        </NavigationMenuItem>
        <NavigationMenuItem>
          <NavigationMenuTrigger className={navigationMenuTriggerStyle()}>
            Documentation
          </NavigationMenuTrigger>
          <NavigationMenuContent>
            <ul className="grid w-64 max-w-[calc(var(--available-width)-0.5rem)] p-2">
              <li>
                <NavigationMenuLink
                  className={navigationMenuTriggerStyle()}
                  href="https://stack-effect.lloydrichards.dev/reference/cli"
                >
                  CLI reference
                </NavigationMenuLink>
              </li>
              <li>
                <NavigationMenuLink
                  className={navigationMenuTriggerStyle()}
                  href="https://stack-effect.lloydrichards.dev/getting-started"
                >
                  Build your first project
                </NavigationMenuLink>
              </li>
              <li>
                <NavigationMenuLink
                  className={navigationMenuTriggerStyle()}
                  href="https://stack-effect.lloydrichards.dev/author"
                >
                  Catalog authoring
                </NavigationMenuLink>
              </li>
            </ul>
          </NavigationMenuContent>
        </NavigationMenuItem>
        <NavigationMenuItem>
          <NavigationMenuLink
            className={navigationMenuTriggerStyle()}
            href="https://github.com/lloydrichards/stack-effect"
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub
          </NavigationMenuLink>
        </NavigationMenuItem>
      </NavigationMenuList>
    </NavigationMenu>
  ),
  parameters: {
    layout: "centered",
  },
} satisfies Meta<typeof NavigationMenu>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Open Documentation with the keyboard to reach the project and author guides.
 */
export const Default: Story = {};

/** Use `size="header"` for top-level links and `active` to mark the current page. */
export const HeaderLinks: Story = {
  render: (args) => (
    <NavigationMenu aria-label="Primary" {...args}>
      <NavigationMenuList>
        <NavigationMenuItem>
          <NavigationMenuLink
            size="header"
            active
            href="https://stack-effect.lloydrichards.dev/"
          >
            Home
          </NavigationMenuLink>
        </NavigationMenuItem>
        <NavigationMenuItem>
          <NavigationMenuLink
            size="header"
            href="https://stack-effect.lloydrichards.dev/builder"
          >
            Builder
          </NavigationMenuLink>
        </NavigationMenuItem>
        <NavigationMenuItem>
          <NavigationMenuLink
            size="header"
            href="https://stack-effect.lloydrichards.dev/explorer"
          >
            Explorer
          </NavigationMenuLink>
        </NavigationMenuItem>
      </NavigationMenuList>
    </NavigationMenu>
  ),
};

export const ShouldOpenMenuWithKeyboard: Story = {
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, canvasElement, userEvent }) => {
    const trigger = canvas.getByRole("button", { name: "Documentation" });
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.tab();
    await userEvent.tab();
    await expect(trigger).toHaveFocus();
    await userEvent.keyboard("{Enter}");

    const guide = await body.findByRole("link", {
      name: "Build your first project",
    });

    await waitFor(() => expect(guide).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(guide).not.toBeInTheDocument());
    await expect(trigger).toHaveFocus();
  },
};
