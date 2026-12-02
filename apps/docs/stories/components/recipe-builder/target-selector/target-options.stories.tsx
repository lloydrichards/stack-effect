import { TargetKind } from "@repo/domain/Catalog";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent } from "storybook/test";
import { AddTargetPicker } from "~/components/recipe-builder/target-selector/target-options";

const meta = {
  title: "recipe-builder/AddTargetPicker",
  component: AddTargetPicker,
  tags: ["!autodocs"],
  parameters: { layout: "padded" },
  args: {
    catalogFailed: false,
    instances: [],
    onAddDatabase: undefined,
    onAddTarget: fn(),
    runtime: "bun",
    showCatalogSources: false,
    targets: [
      {
        kind: TargetKind.make("client-react"),
        title: "React Client",
        description: "A frontend application built with React.",
        defaultName: "web",
        placement: { root: "apps", defaultDirectory: "web" },
        supportedRuntimes: ["bun", "node"],
        requiredModules: [],
      },
      {
        kind: TargetKind.make("cli"),
        title: "CLI",
        description: "A command-line application.",
        placement: { root: "apps", defaultDirectory: "cli" },
        supportedRuntimes: ["bun", "node", "deno"],
        requiredModules: [],
      },
    ],
  },
} satisfies Meta<typeof AddTargetPicker>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Show where the selected target will go before it is added. */
export const PreviewTargetPath: Story = {
  name: "Preview the target path",
  play: async ({ args, canvas }) => {
    const addTarget = canvas.getByRole("button", { name: "Add target" });
    await expect(addTarget).toBeDisabled();

    await userEvent.click(canvas.getByText("React Client"));

    await expect(canvas.getByText("apps/web")).toBeVisible();
    await expect(addTarget).toBeEnabled();
    await expect(args.onAddTarget).not.toHaveBeenCalled();
  },
};

/** Keep an incompatible target visible and explain why it is disabled. */
export const IncompatibleRuntime: Story = {
  name: "Explain an incompatible runtime",
  args: { runtime: "deno" },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("radio", { name: /React Client/ }),
    ).toBeDisabled();
    await expect(canvas.getByText("Unavailable on deno.")).toBeVisible();
    await expect(canvas.getByRole("radio", { name: /CLI/ })).toBeEnabled();
  },
};
