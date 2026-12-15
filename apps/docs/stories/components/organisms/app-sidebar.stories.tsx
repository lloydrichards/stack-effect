import type { Meta, StoryObj } from "@storybook/react-vite";
import { MemoryRouter } from "react-router";
import { expect } from "storybook/test";
import { SidebarProvider } from "~/components/atoms/sidebar";
import { AppSidebar } from "~/components/organisms/app-sidebar";

const meta = {
  title: "organisms/AppSidebar",
  id: "components-organisms-app-sidebar",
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

export const Stack: Story = {
  render: () => sidebarAt("/getting-started"),
};

/** Switching sections opens its overview and replaces the reference links. */
export const Author: Story = {
  render: () => sidebarAt("/getting-started"),
  play: async ({ canvas, userEvent }) => {
    const stack = canvas.getByRole("link", { name: "Stack" });
    const author = canvas.getByRole("link", { name: "Author" });
    await expect(stack.offsetWidth).toEqual(author.offsetWidth);
    await userEvent.click(author);
    await expect(
      canvas.getByRole("link", { current: "location" }),
    ).toHaveAccessibleName("Author");
    await expect(
      canvas.getByRole("link", { current: "page" }),
    ).toHaveAccessibleName("Overview");
    await expect(canvas.getByRole("link", { current: "page" })).toHaveAttribute(
      "href",
      "/author",
    );
    await expect(canvas.getByText("API reference")).toBeVisible();
    await expect(canvas.queryByText("CLI reference")).not.toBeInTheDocument();
  },
};
