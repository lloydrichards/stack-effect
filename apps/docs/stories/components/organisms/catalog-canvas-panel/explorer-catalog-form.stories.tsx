import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, waitFor } from "storybook/test";
import { ExplorerCatalogForm } from "~/components/organisms/catalog-canvas-panel/explorer-catalog-form";

/** Collect a registry name and URL. The caller validates the source and returns any error to the form. */
const meta = {
  title: "organisms/ExplorerCatalogForm",
  id: "catalog-graph-explorercatalogform",
  component: ExplorerCatalogForm,
  argTypes: { onAdd: { control: false } },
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

/** Keep the form beside the catalog list when there is room to expand. */
export const Default: Story = {
  name: "Add a catalog inline on desktop",
  globals: { viewport: { value: "desktop", isRotated: false } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByText("Add catalog by URL", { selector: "summary" }),
    );

    const name = canvas.getByRole("textbox", { name: "Catalog name" });
    const url = canvas.getByRole("textbox", { name: "Registry JSON URL" });

    await expect(url).toBeVisible();
    await expect(url.getBoundingClientRect().top).toBeGreaterThan(
      name.getBoundingClientRect().bottom,
    );
    await userEvent.type(name, "team");
    await userEvent.type(url, "https://catalogs.example.dev/team.json");
    await userEvent.click(canvas.getByRole("button", { name: "Add catalog" }));
    await expect(args.onAdd).toHaveBeenCalledWith({
      name: "team",
      url: "https://catalogs.example.dev/team.json",
    });
    await expect(name).toHaveValue("");
    await expect(url).toHaveValue("");
    await userEvent.click(
      canvas.getByText("Add catalog by URL", { selector: "summary" }),
    );
  },
};

/** On a phone, move the inputs into a sheet with larger touch targets. */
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
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(
        canvas.getByRole("button", { name: "Add catalog by URL" }),
      ).toHaveFocus(),
    );
  },
};
