import type { Meta, StoryObj } from "@storybook/react-vite";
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
 * A collection of links for navigating websites.
 */
const meta = {
  id: "ui-base-navigationmenu",
  title: "atoms/NavigationMenu",
  component: NavigationMenu,
  tags: ["autodocs"],
  argTypes: {},
  render: (args) => (
    <NavigationMenu aria-label="Documentation" {...args}>
      <NavigationMenuList>
        <NavigationMenuItem>
          <NavigationMenuLink
            className={navigationMenuTriggerStyle()}
            href="https://ui.shadcn.com/docs"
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
                  href="https://ui.shadcn.com/docs/components/base/navigation-menu#api-reference"
                >
                  API Reference
                </NavigationMenuLink>
              </li>
              <li>
                <NavigationMenuLink
                  className={navigationMenuTriggerStyle()}
                  href="https://ui.shadcn.com/docs/installation"
                >
                  Getting Started
                </NavigationMenuLink>
              </li>
              <li>
                <NavigationMenuLink
                  className={navigationMenuTriggerStyle()}
                  href="https://ui.shadcn.com/docs/theming"
                >
                  Guides
                </NavigationMenuLink>
              </li>
            </ul>
          </NavigationMenuContent>
        </NavigationMenuItem>
        <NavigationMenuItem>
          <NavigationMenuLink
            className={navigationMenuTriggerStyle()}
            href="https://github.com/shadcn-ui/ui"
            target="_blank"
            rel="noopener noreferrer"
          >
            External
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
 * The default form of the navigation menu.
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
            href="https://ui.shadcn.com/docs"
          >
            Overview
          </NavigationMenuLink>
        </NavigationMenuItem>
        <NavigationMenuItem>
          <NavigationMenuLink
            size="header"
            href="https://ui.shadcn.com/docs/installation"
          >
            Installation
          </NavigationMenuLink>
        </NavigationMenuItem>
        <NavigationMenuItem>
          <NavigationMenuLink
            size="header"
            href="https://ui.shadcn.com/docs/theming"
          >
            Theming
          </NavigationMenuLink>
        </NavigationMenuItem>
      </NavigationMenuList>
    </NavigationMenu>
  ),
};
