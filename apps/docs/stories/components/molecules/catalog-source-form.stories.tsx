import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";
import { CatalogSourceForm } from "~/components/molecules/catalog-source-form";

const meta = {
  title: "molecules/CatalogSourceForm",
  component: CatalogSourceForm,
  parameters: { layout: "padded" },
} satisfies Meta<typeof CatalogSourceForm>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Keep both fields editable after a catalog name is rejected. */
export const CorrectRejectedEntry: Story = {
  name: "Correct a rejected catalog entry",
  parameters: {
    docs: {
      source: {
        code: `<CatalogSourceForm
  onAdd={({ name }) =>
    name === "team" ? "A catalog named team is already listed." : undefined
  }
/>`,
      },
    },
  },
  args: {
    onAdd: ({ name }) =>
      name === "team" ? "A catalog named team is already listed." : undefined,
  },
  play: async ({ canvas }) => {
    const name = canvas.getByRole("textbox", { name: "Catalog name" });
    const url = canvas.getByRole("textbox", { name: "Catalog URL" });
    const registryUrl = "https://example.com/registry/catalog.json";

    await userEvent.type(name, "team");
    await userEvent.type(url, registryUrl);
    await userEvent.click(canvas.getByRole("button", { name: "Add catalog" }));

    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "A catalog named team is already listed.",
    );
    await expect(name).toHaveValue("team");
    await expect(url).toHaveValue(registryUrl);
  },
};
