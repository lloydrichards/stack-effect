import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn } from "storybook/test";
import { FieldSet } from "~/components/atoms/field";
import { Tree, TreeItem } from "~/components/atoms/tree";
import { ModuleLegend, ModuleRow } from "~/components/molecules/module-row";
import renderSources from "./module-row.stories.tsx?story-renders";

/** Use a checkbox for optional modules. A lock marks requirements that the target includes automatically. */
const meta = {
  title: "molecules/ModuleRow",
  component: ModuleRow,
  parameters: {
    layout: "padded",
    docs: { source: { code: renderSources["RenderModuleRow"] } },
    controls: { include: ["children", "Initially checked"] },
  },
  decorators: (Story, { args }) => <Story key={String(args.checked)} />,
  argTypes: {
    checked: { name: "Initially checked", control: "boolean" },
    children: { control: "text" },
  },
  args: {
    children: "HTTP API Endpoints",
    checked: false,
    required: false,
    disabled: false,
    onToggle: fn(),
  },
  render: function RenderModuleRow(args) {
    const [checked, setChecked] = useState(args.checked);

    return (
      <FieldSet className="max-w-sm">
        <ModuleLegend />
        <Tree mode="list">
          <TreeItem>
            <ModuleRow
              {...args}
              checked={checked}
              onToggle={() => {
                setChecked(!checked);
                args.onToggle();
              }}
            />
          </TreeItem>
        </Tree>
      </FieldSet>
    );
  },
} satisfies Meta<typeof ModuleRow>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Optional modules can be added or removed with the keyboard. */
export const Default: Story = {
  name: "Optional module",
};

export const ShouldToggleWithSpace: Story = {
  tags: ["!dev", "!autodocs"],
  play: async ({ args, canvas, userEvent }) => {
    const checkbox = canvas.getByRole("checkbox", {
      name: typeof args.children === "string" ? args.children : /./,
    });

    await userEvent.tab();
    await expect(checkbox).toHaveFocus();
    await userEvent.keyboard(" ");
    await expect(checkbox).toBeChecked();
    await expect(args.onToggle).toHaveBeenCalledTimes(1);
    await userEvent.keyboard(" ");
    await expect(checkbox).not.toBeChecked();
    await expect(args.onToggle).toHaveBeenCalledTimes(2);
  },
};

/** A locked requirement has no checkbox. */
export const Required: Story = {
  args: { children: "Vite TypeScript Preset", required: true, checked: true },
  parameters: { controls: { include: ["children"] } },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("checkbox")).not.toBeInTheDocument();
    await expect(
      canvas.getByText("(automatically included)"),
    ).toBeInTheDocument();
  },
};

/** Explain which selection prevents the reader from enabling a conflicting module. */
export const Conflict: Story = {
  args: {
    children: "Nx",
    conflict: true,
    disabled: true,
    reason: "Remove Turborepo to use Nx.",
  },
  parameters: { controls: { include: ["children", "reason"] } },
  play: async ({ args, canvas }) => {
    const checkbox = canvas.getByRole("checkbox", {
      name: typeof args.children === "string" ? args.children : /./,
    });

    await expect(checkbox).toHaveAttribute("aria-disabled", "true");
    await expect(checkbox).toHaveAccessibleDescription(args.reason);
    await expect(checkbox).not.toBeChecked();
    await expect(args.onToggle).not.toHaveBeenCalled();
  },
};
