import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, waitFor } from "storybook/test";
import { ExplorerCatalogForm } from "~/components/organisms/catalog-canvas-panel/explorer-catalog-form";

const meta = {
  title: "organisms/ExplorerCatalogForm",
  id: "catalog-graph-explorercatalogform",
  component: ExplorerCatalogForm,
  tags: ["!autodocs"],
  parameters: {
    layout: "padded",
    viewport: {
      options: {
        desktop: {
          name: "Desktop",
          styles: { width: "1120px", height: "860px" },
        },
        phone: {
          name: "Phone",
          styles: { width: "390px", height: "844px" },
        },
      },
    },
  },
  args: { onAdd: fn(() => undefined) },
  decorators: [
    (Story) => (
      <div className="w-64 max-md:w-34">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ExplorerCatalogForm>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "Add a catalog inline on desktop",
  globals: { viewport: { value: "desktop", isRotated: false } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByText("Add catalog by URL", { selector: "summary" }),
    );

    const name = canvas.getByRole("textbox", { name: "Catalog name" });
    const url = canvas.getByRole("textbox", { name: "Registry JSON URL" });

    await expect(url).toBeVisible();
    await expect(url.getBoundingClientRect().top).toBeGreaterThan(
      name.getBoundingClientRect().bottom,
    );
  },
};

export const Mobile: Story = {
  name: "Add a catalog in the mobile bottom sheet",
  globals: { viewport: { value: "phone", isRotated: false } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Add catalog by URL" }),
    );

    const sheet = await screen.findByRole("dialog", {
      name: "Add catalog by URL",
    });

    const url = await screen.findByRole("textbox", {
      name: "Registry JSON URL",
    });

    await expect(sheet).toContainElement(url);
    await waitFor(() => expect(url).toBeVisible());
    await expect(url.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  },
};
