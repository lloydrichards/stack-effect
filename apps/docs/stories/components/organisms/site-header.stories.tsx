import type { Meta, StoryObj } from "@storybook/react-vite";
import { MemoryRouter } from "react-router";
import { MINIMAL_VIEWPORTS } from "storybook/viewport";
import { SidebarProvider } from "~/components/atoms/sidebar";
import { AppSidebar } from "~/components/organisms/app-sidebar";
import {
  DocumentationHeader,
  SiteHeader,
} from "~/components/organisms/site-header";

const meta = {
  title: "organisms/SiteHeader",
  component: SiteHeader,
  parameters: {
    layout: "fullscreen",
    docs: { source: { type: "dynamic" } },
    viewport: { options: { mobile1: MINIMAL_VIEWPORTS.mobile1 } },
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

/** Keep the Docs sidebar trigger next to primary navigation on small screens. */
export const MobileDocumentation: Story = {
  name: "Open the Docs sidebar on mobile",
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
};
