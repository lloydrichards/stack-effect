import type { Meta, StoryObj } from "@storybook/react-vite";
import { MemoryRouter } from "react-router";
import { expect } from "storybook/test";
import { SidebarProvider } from "~/components/atoms/sidebar";
import { AppSidebar } from "~/components/organisms/app-sidebar";

/** The router selects the Stack or Author navigation. SidebarProvider controls the mobile drawer. */
const meta = {
  title: "organisms/AppSidebar",
  id: "components-organisms-app-sidebar",
  component: AppSidebar,
  parameters: {
    layout: "fullscreen",
    docs: { story: { inline: false, height: "672px" } },
  },
} satisfies Meta<typeof AppSidebar>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Show the active tutorial within the project guides. */
export const Stack: Story = {
  render: () => (
    <MemoryRouter initialEntries={["/getting-started"]}>
      <SidebarProvider>
        <AppSidebar />
      </SidebarProvider>
    </MemoryRouter>
  ),
};

/** Catalog authors start on the overview with the API reference below the guides. */
export const Author: Story = {
  render: () => (
    <MemoryRouter initialEntries={["/author"]}>
      <SidebarProvider>
        <AppSidebar />
      </SidebarProvider>
    </MemoryRouter>
  ),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("link", { current: "location" }),
    ).toHaveAccessibleName("Author");
    await expect(canvas.getByText("API reference")).toBeVisible();
  },
};

export const ShouldSwitchSections: Story = {
  ...Stack,
  tags: ["!dev", "!autodocs"],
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
