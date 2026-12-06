import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, waitFor } from "storybook/test";
import { ExplorerCatalogForm } from "~/components/catalog-graph/explorer-catalog-form";

const meta = {
  title: "catalog-graph/ExplorerCatalogForm",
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
    await expect(
      canvas.getByRole("textbox", { name: "Registry JSON URL" }),
    ).toBeVisible();
  },
};

export const Mobile: Story = {
  name: "Open the add panel from a narrow rail",
  globals: { viewport: { value: "phone", isRotated: false } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Add catalog by URL" }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("textbox", { name: "Registry JSON URL" }),
      ).toBeVisible(),
    );
  },
};
