import type { Meta, StoryObj } from "@storybook/react-vite";
import { MemoryRouter } from "react-router";
import { expect, screen, waitFor } from "storybook/test";
import { MINIMAL_VIEWPORTS } from "storybook/viewport";
import { SidebarProvider } from "~/components/atoms/sidebar";
import { AppSidebar } from "~/components/organisms/app-sidebar";
import {
  DocumentationHeader,
  SiteHeader,
} from "~/components/organisms/site-header";

/** Use the site header for top-level routes and the documentation header to add a sidebar toggle. */
const meta = {
  title: "organisms/SiteHeader",
  component: SiteHeader,
  parameters: {
    layout: "fullscreen",
    docs: { source: { type: "dynamic" } },
    viewport: {
      options: {
        mobile1: MINIMAL_VIEWPORTS.mobile1,
        phone: { name: "Phone", styles: { width: "360px", height: "740px" } },
      },
    },
  },
} satisfies Meta<typeof SiteHeader>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Mark the user's current top-level section. Follow a link to change it. */
export const CurrentSection: Story = {
  render: () => (
    <MemoryRouter initialEntries={["/explorer"]}>
      <SiteHeader />
    </MemoryRouter>
  ),
};

/** All four destinations stay one tap away on a phone. */
export const MobileSite: Story = {
  ...CurrentSection,
  globals: { viewport: { value: "phone", isRotated: false } },
  play: async ({ canvas, userEvent }) => {
    const header = canvas.getByRole("banner");
    await expect(header.scrollWidth).toBeLessThanOrEqual(header.clientWidth);
    const docs = canvas.getByRole("link", { name: "Docs" });
    await userEvent.click(docs);
    await expect(docs).toHaveAttribute("aria-current", "page");
    const explorer = canvas.getByRole("link", { name: "Explorer" });
    await userEvent.click(explorer);
    await expect(explorer).toHaveAttribute("aria-current", "page");
  },
};

/** The sidebar and theme controls flank the links even at 320px. */
export const MobileDocumentation: Story = {
  name: "Open the Docs sidebar on mobile",
  // The fixed sidebar needs its own viewport on a wide Docs page.
  parameters: { docs: { story: { inline: false, height: "320px" } } },
  globals: { viewport: { value: "mobile1", isRotated: false } },
  render: () => (
    <MemoryRouter initialEntries={["/catalog-registry"]}>
      <SidebarProvider className="min-h-64">
        <AppSidebar />
        <div className="min-w-0 flex-1">
          <DocumentationHeader />
        </div>
      </SidebarProvider>
    </MemoryRouter>
  ),
  play: async ({ canvas, userEvent }) => {
    const header = canvas.getByRole("banner");
    await expect(header.scrollWidth).toBeLessThanOrEqual(header.clientWidth);
    const trigger = canvas.getByRole("button", { name: "Toggle Sidebar" });
    const theme = canvas.getByRole("button", { name: /Switch to .* mode/ });
    const links = canvas.getAllByRole("link");
    await expect(links).toHaveLength(4);

    for (const control of [trigger, ...links, theme]) {
      const rect = control.getBoundingClientRect();
      await expect(rect.width).toBeGreaterThanOrEqual(44);
      await expect(rect.height).toBeGreaterThanOrEqual(44);
      await expect(rect.top).toEqual(trigger.getBoundingClientRect().top);
    }

    await userEvent.click(trigger);
    const sidebar = await screen.findByRole("dialog", { name: "Sidebar" });
    await waitFor(() => expect(sidebar).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};
