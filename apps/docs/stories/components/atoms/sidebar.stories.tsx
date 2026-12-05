import type { Meta, StoryObj } from "@storybook/react-vite";
import { Calendar, Home, Inbox, Search, Settings } from "lucide-react";
import { expect, waitFor } from "storybook/test";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "~/components/atoms/sidebar";

/**
 * A composable, themeable and customizable sidebar component.
 */
const meta = {
  id: "ui-base-sidebar",
  title: "atoms/Sidebar",
  component: Sidebar,
  tags: ["autodocs"],
  argTypes: {
    side: {
      options: ["left", "right"],
      control: { type: "radio" },
    },
    variant: {
      options: ["sidebar", "floating", "inset"],
      control: { type: "radio" },
    },
    collapsible: {
      options: ["offcanvas", "icon", "none"],
      control: { type: "radio" },
    },
  },
  args: {
    side: "left",
    variant: "sidebar",
    collapsible: "icon",
  },
  parameters: {
    layout: "fullscreen",
  },
} satisfies Meta<typeof Sidebar>;

export default meta;

type Story = StoryObj<typeof Sidebar>;

/**
 * A simple sidebar with a group of menu items.
 */
export const Simple: Story = {
  render: (args) => {
    const items = [
      { title: "Home", url: "#", icon: Home },
      { title: "Inbox", url: "#", icon: Inbox },
      { title: "Calendar", url: "#", icon: Calendar },
      { title: "Search", url: "#", icon: Search },
      { title: "Settings", url: "#", icon: Settings },
    ];

    return (
      <SidebarProvider>
        <Sidebar {...args}>
          <SidebarHeader />
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupLabel>Application</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {items.map((item) => (
                    <SidebarMenuItem key={item.title}>
                      <SidebarMenuButton
                        render={(props) => <a href={item.url} {...props} />}
                      >
                        <item.icon />
                        <span>{item.title}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter />
        </Sidebar>
        <section className="m-4">
          <SidebarTrigger />
          <div className="size-full" />
        </section>
      </SidebarProvider>
    );
  },
};

export const ShouldCloseOpen: Story = {
  ...Simple,
  name: "Collapse and expand the sidebar",
  tags: ["!dev", "!autodocs"],
  parameters: {
    viewport: {
      options: {
        desktop: {
          name: "Desktop",
          styles: { width: "1024px", height: "720px" },
        },
      },
    },
  },
  globals: { viewport: { value: "desktop", isRotated: false } },
  beforeEach: () => {
    const key = "sidebar_state";
    const previous = localStorage.getItem(key);

    localStorage.removeItem(key);

    return () => {
      if (previous === null) localStorage.removeItem(key);
      else localStorage.setItem(key, previous);
    };
  },
  play: async ({ canvas, step, userEvent }) => {
    const trigger = canvas.getByRole("button", { name: "Toggle Sidebar" });
    const label = canvas.getByText("Application", { exact: true });

    await expect(label).toBeVisible();

    await step("Collapse the sidebar", async () => {
      await userEvent.click(trigger);
      await waitFor(() => expect(label).not.toBeVisible());
      await expect(canvas.getByRole("link", { name: "Home" })).toBeVisible();
    });

    await step("Expand the sidebar", async () => {
      await userEvent.click(trigger);
      await waitFor(() => expect(label).toBeVisible());
    });
  },
};
