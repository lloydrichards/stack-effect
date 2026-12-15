import type { Meta, StoryObj } from "@storybook/react-vite";
import { MemoryRouter } from "react-router";
import { expect } from "storybook/test";
import { SidebarProvider } from "~/components/atoms/sidebar";
import { AppSidebar } from "~/components/organisms/app-sidebar";

const meta = {
  component: AppSidebar,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof AppSidebar>;

export default meta;

type Story = StoryObj<typeof meta>;

const sidebarAt = (pathname: string) => (
  <MemoryRouter initialEntries={[pathname]}>
    <SidebarProvider>
      <AppSidebar />
    </SidebarProvider>
  </MemoryRouter>
);

export const Projects: Story = {
  render: () => sidebarAt("/getting-started"),
};

/** Switching sections opens its overview and replaces the reference links. */
export const CatalogAuthors: Story = {
  render: () => sidebarAt("/getting-started"),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("link", { name: "Catalog authors" }),
    );
    await expect(
      canvas.getByRole("link", { current: "location" }),
    ).toHaveAccessibleName("Catalog authors");
    await expect(
      canvas.getByRole("link", { current: "page" }),
    ).toHaveAccessibleName("Catalog authoring overview");
    await expect(canvas.getByText("Author API reference")).toBeVisible();
    await expect(canvas.queryByText("CLI Reference")).not.toBeInTheDocument();
  },
};
