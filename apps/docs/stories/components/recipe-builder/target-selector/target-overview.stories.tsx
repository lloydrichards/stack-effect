import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent } from "storybook/test";
import { TargetOverview } from "~/components/recipe-builder/target-selector/target-overview";
import { TargetPanel } from "~/components/recipe-builder/target-selector/target-panel";

const meta = {
  title: "recipe-builder/TargetOverview",
  component: TargetOverview,
  parameters: { layout: "padded" },
  args: { onAddTarget: fn() },
} satisfies Meta<typeof TargetOverview>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Show which target the user selected and why another target was included. */
export const TargetProvenance: Story = {
  name: "See why a target was included",
  args: {
    children: (
      <>
        <TargetPanel
          id="web"
          kind="client-react"
          title="React Client"
          displayName="web"
          selectedDirectly
          path="apps/web"
          expanded={false}
          onToggle={() => {}}
        />
        <TargetPanel
          id="api"
          kind="server"
          title="Server"
          displayName="api"
          path="apps/api"
          origin="Included by HTTP API Client in client-react/web"
          expanded={false}
          onToggle={() => {}}
        />
      </>
    ),
  },
  play: async ({ args, canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Configure modules for api, server" }),
    ).toHaveAccessibleDescription(
      "apps/api Included by HTTP API Client in client-react/web",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Add another target" }),
    );
    await expect(args.onAddTarget).toHaveBeenCalled();
  },
};
