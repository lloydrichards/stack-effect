import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { CatalogSourceForm } from "~/components/molecules/catalog-source-form";

const meta = {
  title: "molecules/CatalogSourceForm",
  component: CatalogSourceForm,
  parameters: {
    layout: "padded",
    viewport: {
      options: {
        builderPanel: {
          name: "Builder panel",
          styles: { width: "452px", height: "260px" },
        },
      },
    },
  },
  args: {
    noValidate: true,
  },
  decorators: [
    (Story) => (
      <div className="w-full max-w-[26.25rem]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof CatalogSourceForm>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Keep both fields and the action on one row when the panel is wide enough. */
export const Default: Story = {
  name: "Add a catalog in a single row",
  args: { onAdd: fn(() => undefined) },
  globals: { viewport: { value: "builderPanel", isRotated: false } },
  play: async ({ args, canvas, userEvent }) => {
    const name = canvas.getByRole("textbox", { name: "Catalog name" });

    const url = canvas.getByRole("textbox", {
      name: args.urlLabel ?? "Catalog URL",
    });

    const add = canvas.getByRole("button", { name: "Add catalog" });
    const registryUrl = "https://example.dev/catalog.json";
    const rowTop = name.getBoundingClientRect().top;

    await expect(url.getBoundingClientRect().top).toBeCloseTo(rowTop);
    await expect(add.getBoundingClientRect().top).toBeCloseTo(rowTop);

    await userEvent.click(name);
    await userEvent.type(name, "team");
    await userEvent.tab();
    await expect(url).toHaveFocus();
    await userEvent.type(url, registryUrl);
    await userEvent.tab();
    await expect(add).toHaveFocus();
    await userEvent.keyboard("{Enter}");

    await expect(args.onAdd).toHaveBeenCalledWith({
      name: "team",
      url: registryUrl,
    });
    await expect(name).toHaveValue("");
    await expect(url).toHaveValue("");
  },
};

/** Stack the inputs in a narrow rail, even when the form has room for one row. */
export const Stacked: Story = {
  args: { layout: "stacked", noValidate: false, onAdd: fn(() => undefined) },
};

/** Submit `team` to see a duplicate name error. Change the name to retry with the same URL. */
export const CorrectRejectedEntry: Story = {
  name: "Correct a rejected catalog entry",
  globals: { viewport: { value: "builderPanel", isRotated: false } },
  args: {
    onAdd: ({ name }) =>
      name === "team" ? "A catalog named team is already listed." : undefined,
  },
  play: async ({ args, canvas, userEvent }) => {
    const name = canvas.getByRole("textbox", { name: "Catalog name" });

    const url = canvas.getByRole("textbox", {
      name: args.urlLabel ?? "Catalog URL",
    });

    const registryUrl = "https://example.dev/catalog.json";

    await userEvent.type(name, "team");
    await userEvent.type(url, registryUrl);
    await userEvent.click(canvas.getByRole("button", { name: "Add catalog" }));

    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "A catalog named team is already listed.",
    );
    await expect(name).toHaveValue("team");
    await expect(url).toHaveValue(registryUrl);

    await userEvent.clear(name);
    await userEvent.type(name, "platform");
    await userEvent.click(canvas.getByRole("button", { name: "Add catalog" }));
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
    await expect(name).toHaveValue("");
    await expect(url).toHaveValue("");
  },
};
