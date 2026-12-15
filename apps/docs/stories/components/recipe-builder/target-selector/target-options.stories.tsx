import { TargetKind } from "@repo/domain/Catalog";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, within } from "storybook/test";
import { AddTargetPicker } from "~/components/recipe-builder/target-selector/target-options";
import { recipeCatalogFixture } from "../../../../test/components/recipe-builder/recipe-fixtures";

const meta = {
  title: "recipe-builder/AddTargetPicker",
  component: AddTargetPicker,
  tags: ["!autodocs"],
  parameters: {
    layout: "padded",
    controls: { disableSaveFromUI: false, exclude: ["catalog", "instances"] },
  },
  decorators: (Story) => (
    <div className="max-w-lg">
      <Story />
    </div>
  ),
  args: {
    catalog: {
      sources: [
        {
          name: "official",
          sourceUrl: "https://docs.example.test/registry/v1/catalog.json",
          requires: [],
          freshness: "current",
        },
      ],
      targets: [
        {
          kind: TargetKind.make("client-react"),
          title: "React Client",
          description: "A frontend application built with React",
          defaultName: "web",
          requiredModules: [],
        },
        {
          kind: TargetKind.make("server"),
          title: "Server",
          description: "A backend application, such as an API server",
          defaultName: "api",
          requiredModules: [],
        },
      ],
      targetModules: [],
      configuration: {
        git: [],
        typescript: [],
        monorepo: [],
        lint: [],
        format: [],
        test: [],
        devenv: [],
        presets: [],
      },
    },
    catalogFailed: false,
    instances: [],
    onAddTarget: fn(),
    runtime: "bun",
  },
} satisfies Meta<typeof AddTargetPicker>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Search for a target by title or description before choosing its directory. */
export const Default: Story = {
  tags: ["manifest"],
  parameters: { controls: { disableSaveFromUI: true } },
};

/** Review an optional target name and its destination before adding it to the Selection. */
export const PreviewTargetPath: Story = {
  name: "Name a target before adding",
  tags: ["manifest"],
  parameters: { controls: { disableSaveFromUI: true } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(
      canvas.getByRole("searchbox", { name: "Search targets" }),
      "frontend",
    );
    await userEvent.click(
      canvas.getByText("A frontend application built with React"),
    );
    await expect(canvas.getByText("apps/client-web")).toBeVisible();
    await userEvent.type(
      canvas.getByRole("textbox", { name: "Target name (optional)" }),
      "team/web",
    );
    await expect(canvas.getByText("apps/team/web")).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Add React Client" }),
    ).toBeEnabled();
    await expect(args.onAddTarget).not.toHaveBeenCalled();
  },
};

export const ShouldUseTheCatalogDefaultWhenNameIsBlank: Story = {
  tags: ["!dev", "!autodocs"],
  args: {
    catalog: {
      ...recipeCatalogFixture,
      targets: [
        {
          kind: TargetKind.make("package"),
          title: "Shared Package",
          description: "A reusable workspace package",
          defaultName: "Shared Package",
          requiredModules: [],
        },
      ],
    },
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: /Shared Package/u }),
    );

    const name = canvas.getByRole("textbox", {
      name: "Target name (optional)",
    });

    const add = canvas.getByRole("button", { name: "Add Shared Package" });

    await expect(name).toHaveValue("");
    await expect(canvas.getByText("packages/shared-package")).toBeVisible();
    await expect(add).toBeEnabled();

    await userEvent.click(add);
    await expect(args.onAddTarget).toHaveBeenCalledWith(
      "package",
      "shared-package",
    );
  },
};

/** Distinguish targets with the same title from different catalogs. */
export const CatalogSources: Story = {
  args: {
    catalog: {
      ...recipeCatalogFixture,
      sources: [
        ...recipeCatalogFixture.sources,
        {
          name: "labs",
          sourceUrl: "https://docs.example.test/registry/v1/labs.json",
          requires: [],
          freshness: "current",
        },
      ],
      targets: [
        {
          kind: TargetKind.make("client-react"),
          title: "React Client",
          description: "A frontend application built with React",
          defaultName: "web",
          requiredModules: [],
          source: "official",
        },
        {
          kind: TargetKind.make("client-react-labs"),
          title: "React Client",
          description: "An experimental React frontend",
          defaultName: "web",
          requiredModules: [],
          source: "labs",
        },
      ],
    },
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      canvas.getByRole("button", { name: /^React Client official/u }),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: /^React Client labs/u }),
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Add React Client" }),
    );
    await expect(args.onAddTarget).toHaveBeenCalledWith(
      "client-react-labs",
      "",
    );
  },
};

/** Keep incompatible results visible and explain why they are unavailable. */
export const IncompatibleRuntime: Story = {
  name: "Explain an incompatible runtime",
  args: {
    runtime: "deno",
    catalog: {
      ...recipeCatalogFixture,
      targets: [
        ...recipeCatalogFixture.targets,
        {
          kind: TargetKind.make("docs"),
          title: "Documentation Site",
          description: "A static documentation site",
          supportedRuntimes: ["bun"],
          requiredModules: [],
        },
      ],
    },
  },
  play: async ({ canvas }) => {
    const docs = canvas.getByRole("button", {
      name: "Documentation Site Unavailable on deno.",
    });

    await expect(docs).toHaveAttribute("aria-disabled", "true");
    await expect(within(docs).getByText("Unavailable on deno.")).toBeVisible();
  },
};

/** Wait for catalog data before offering a search field. */
export const Loading: Story = {
  args: { catalog: undefined },
};

/** A catalog can supply modules without declaring any application targets. */
export const EmptyCatalog: Story = {
  args: { catalog: { ...recipeCatalogFixture, targets: [] } },
};
