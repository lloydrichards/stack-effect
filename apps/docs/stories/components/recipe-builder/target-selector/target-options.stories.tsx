import { TargetKind } from "@repo/domain/Catalog";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Plus } from "lucide-react";
import type { ComponentProps } from "react";
import { expect, fn, userEvent } from "storybook/test";
import { Button } from "~/components/atoms/button";
import {
  AddTargetPathPreview,
  AddTargetPicker,
  AddTargetPickerOption,
  AddTargetPickerOptions,
} from "~/components/recipe-builder/target-selector/target-options";
import renderSources from "./target-options.stories.tsx?story-renders";

type StoryArgs = Omit<ComponentProps<typeof AddTargetPicker>, "children">;

const meta = {
  title: "recipe-builder/AddTargetPicker",
  tags: ["!autodocs"],
  parameters: {
    layout: "padded",
    docs: { source: { code: renderSources["RenderAddTargetPicker"] } },
  },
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
  render: function RenderAddTargetPicker(args) {
    return (
      <AddTargetPicker {...args}>
        {({ options, path, canAdd }) => (
          <>
            <AddTargetPickerOptions>
              {options.map((option) => (
                <AddTargetPickerOption key={option.key} option={option} />
              ))}
            </AddTargetPickerOptions>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={!canAdd}>
                <Plus />
                Add target
              </Button>
              <AddTargetPathPreview path={path} />
            </div>
          </>
        )}
      </AddTargetPicker>
    );
  },
} satisfies Meta<StoryArgs>;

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
