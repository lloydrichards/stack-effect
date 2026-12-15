import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, waitFor, within } from "storybook/test";
import { ModuleRow } from "~/components/molecules/module-row";
import { ModuleDetails } from "~/components/recipe-builder/target-selector/module-details";
import renderSources from "./module-details.stories.tsx?story-renders";

const meta = {
  title: "recipe-builder/ModuleDetails",
  component: ModuleDetails,
  tags: ["!autodocs"],
  parameters: {
    layout: "centered",
    controls: { disableSaveFromUI: false },
    docs: { source: { code: renderSources["RenderModuleDetails"] } },
  },
  args: {
    title: "HTTP API Client",
    description: "Call a typed HTTP API from a React client.",
  },
  render: function RenderModuleDetails(args) {
    const [checked, setChecked] = useState(false);

    return (
      <ModuleRow
        required={false}
        checked={checked}
        disabled={false}
        onToggle={() => setChecked((current) => !current)}
        details={<ModuleDetails {...args} />}
      >
        {args.title}
      </ModuleRow>
    );
  },
} satisfies Meta<typeof ModuleDetails>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Show which server supplies the endpoints required by the client. */
export const WithTargetRequirement: Story = {
  args: {
    title: "HTTP API Endpoints",
    description: "Expose typed HTTP endpoints from the server.",
    target: "server/api",
    requirement: "required",
  },
};

export const ShouldOpenWithHoverAndKeyboard: Story = {
  ...WithTargetRequirement,
  tags: ["!dev", "!autodocs"],
  parameters: {
    viewport: {
      options: {
        narrowDesktop: {
          name: "Narrow desktop",
          styles: { width: "900px", height: "640px" },
        },
      },
    },
  },
  globals: { viewport: { value: "narrowDesktop", isRotated: false } },
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const trigger = canvas.getByRole("button", {
      name: `Details for ${args.title}`,
    });

    const body = within(canvasElement.ownerDocument.body);
    const dialog = { name: args.title };
    const row = trigger.closest('[data-slot="tree-row"]');

    await expect(trigger.getBoundingClientRect().width).toBe(24);
    await expect(trigger.getBoundingClientRect().height).toBe(24);
    await expect(row?.getBoundingClientRect().height).toBe(32);

    await userEvent.hover(trigger);
    const details = await body.findByRole("dialog", dialog);
    await waitFor(() => expect(details).toBeVisible());
    await expect(within(details).getByText("server/api")).toBeVisible();
    await userEvent.unhover(trigger);
    await waitFor(() =>
      expect(body.queryByRole("dialog", dialog)).not.toBeInTheDocument(),
    );

    await userEvent.tab();
    await expect(
      canvas.getByRole("checkbox", { name: args.title }),
    ).toHaveFocus();
    await userEvent.tab();
    await expect(trigger).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    const keyboardDetails = await body.findByRole("dialog", dialog);
    await waitFor(() => expect(keyboardDetails).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(body.queryByRole("dialog", dialog)).not.toBeInTheDocument(),
    );
    await expect(trigger).toHaveFocus();
  },
};
