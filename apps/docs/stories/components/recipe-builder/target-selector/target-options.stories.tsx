import { TargetKind } from "@repo/domain/Catalog";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Plus } from "lucide-react";
import type { ComponentProps } from "react";
import { expect, fn, userEvent } from "storybook/test";
import { Button } from "~/components/atoms/button";
import { RadioGroup } from "~/components/atoms/radio-group";
import {
  AddTargetPathPreview,
  AddTargetPicker,
  AddTargetPickerOption,
} from "~/components/recipe-builder/target-selector/target-options";
import renderSources from "./target-options.stories.tsx?story-renders";

type StoryArgs = Omit<ComponentProps<typeof AddTargetPicker>, "children">;

const reactTarget = {
  kind: TargetKind.make("client-react"),
  title: "React Client",
  description: "A frontend application built with React.",
  defaultName: "web",
  placement: { root: "apps", defaultDirectory: "web" },
  supportedRuntimes: ["bun", "node"],
  requiredModules: [],
} satisfies NonNullable<StoryArgs["targets"]>[number];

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
      reactTarget,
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
        {({ options, value, onValueChange, path, canAdd }) => (
          <>
            <RadioGroup
              aria-label="Target type"
              name="target-kind"
              layout="list"
              value={value}
              onValueChange={onValueChange}
            >
              {options.map((option) => (
                <AddTargetPickerOption key={option.value} option={option} />
              ))}
            </RadioGroup>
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

/** Distinguish targets with the same title from different catalogs. */
export const CatalogSources: Story = {
  args: {
    showCatalogSources: true,
    targets: [
      { ...reactTarget, source: "official" },
      {
        ...reactTarget,
        kind: TargetKind.make("client-react-labs"),
        source: "labs",
      },
    ],
  },
  play: async ({ args, canvas }) => {
    await expect(
      canvas.getByRole("radio", { name: "React Client official" }),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("radio", { name: "React Client labs" }),
    );
    await userEvent.click(canvas.getByRole("button", { name: "Add target" }));
    await expect(args.onAddTarget).toHaveBeenCalledWith("client-react-labs");
  },
};

/** Show where the selected target will go before it is added. */
export const PreviewTargetPath: Story = {
  name: "Preview the target path",
  play: async ({ args, canvas }) => {
    const addTarget = canvas.getByRole("button", { name: "Add target" });

    const description = canvas.getByText(
      "A frontend application built with React.",
    );

    await expect(addTarget).toBeDisabled();
    await expect(description).not.toBeVisible();

    await userEvent.click(canvas.getByText("React Client"));

    await expect(description).toBeVisible();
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
    const react = canvas.getByRole("radio", { name: "React Client" });
    await expect(react).toHaveAttribute("aria-disabled", "true");
    await expect(react).toHaveAccessibleDescription("Unavailable on deno.");
    await expect(canvas.getByText("Unavailable on deno.")).toBeVisible();
    await expect(
      canvas.getByRole("radio", { name: "CLI" }),
    ).not.toHaveAttribute("aria-disabled", "true");
  },
};
