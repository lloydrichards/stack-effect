import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState, type ComponentProps } from "react";
import { expect } from "storybook/test";
import { MINIMAL_VIEWPORTS } from "storybook/viewport";
import { FieldDescription } from "~/components/atoms/field";
import {
  TargetPanel,
  TargetPanelContent,
} from "~/components/molecules/target-panel";
import { TargetCard } from "~/components/recipe-builder/target-selector/target-card";
import { TargetOverviewList } from "~/components/recipe-builder/target-selector/target-overview";
import renderSources from "./target-card.stories.tsx?story-renders";

const meta = {
  title: "recipe-builder/TargetCard",
  component: TargetCard,
  tags: ["!autodocs"],
  parameters: {
    layout: "padded",
    controls: { disableSaveFromUI: false },
    docs: { source: { code: renderSources["RenderTargetCard"] } },
    viewport: { options: { narrow: MINIMAL_VIEWPORTS.mobile1 } },
  },
  args: {
    kind: "package",
    title: "Shared package",
    displayName: "domain",
    path: "packages/domain",
  },
  argTypes: { triggerRef: { table: { disable: true } } },
  render: function RenderTargetCard(args) {
    const [selectedTargetId, setSelectedTargetId] = useState<string>();

    return (
      <TargetOverviewList
        selectedTargetId={selectedTargetId}
        onSelectTarget={setSelectedTargetId}
      >
        <TargetPanel id="domain">
          <TargetCard {...args} />
          <TargetPanelContent>
            <div className="py-2">
              <FieldDescription>
                No optional modules for this target.
              </FieldDescription>
            </div>
          </TargetPanelContent>
        </TargetPanel>
      </TargetOverviewList>
    );
  },
} satisfies Meta<typeof TargetCard>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Identify the target and its directory before opening its modules. */
export const Default: Story = {};

/** Show which module included a target automatically. */
export const IncludedAutomatically: Story = {
  args: {
    origin: "Included by HTTP API Client in client-react/web",
  },
};

/** Keep a validation error visible and associated with the Modules trigger. */
export const InvalidName: Story = {
  args: {
    displayName: "domain//shared",
    path: undefined,
    nameError: "Target names must contain safe, non-empty directory segments",
  },
  play: async ({ args, canvas, userEvent }) => {
    const modules = canvas.getByRole("button", {
      name: `Configure modules for ${args.displayName}, ${args.kind}`,
    });

    await userEvent.tab();
    await expect(modules).toHaveFocus();
    await expect(modules).toHaveAccessibleDescription(args.nameError);

    await userEvent.keyboard("{Enter}");
    await expect(modules).toHaveAttribute("aria-expanded", "true");
    await expect(
      canvas.getByText("No optional modules for this target."),
    ).toBeVisible();

    await userEvent.keyboard(" ");
    await expect(modules).toHaveAttribute("aria-expanded", "false");
    await expect(modules).toHaveFocus();
  },
};

const mobileTargets: ReadonlyArray<ComponentProps<typeof TargetCard>> = [
  {
    displayName: "team/customer-operations/jobs",
    kind: "cli",
    title: "CLI",
    path: "apps/team/customer-operations/jobs",
    origin:
      "Required by Scheduled Export and HTTP API Client in client-react/team/customer-operations/dashboard",
  },
  {
    displayName: "domain//shared",
    kind: "package",
    title: "Shared package",
    path: undefined,
    nameError: "Target names must contain safe, non-empty directory segments",
  },
  {
    displayName: "web",
    kind: "client-react",
    title: "React Client",
    path: "apps/web",
    nameError: "Directory conflicts with web at apps/web.",
  },
];

/** Long identity, dependency reason, and both name errors in a narrow list. */
export const MobileTargetNames: Story = {
  parameters: {
    controls: { disable: true },
    docs: {
      source: {
        code: `const mobileTargets = ${JSON.stringify(mobileTargets, null, 2)};\n\n${renderSources["RenderMobileTargetNames"]}`,
      },
    },
  },
  globals: { viewport: { value: "narrow", isRotated: false } },
  render: function RenderMobileTargetNames() {
    const [selectedTargetId, setSelectedTargetId] = useState<string>();

    return (
      <TargetOverviewList
        selectedTargetId={selectedTargetId}
        onSelectTarget={setSelectedTargetId}
      >
        {mobileTargets.map((target) => (
          <TargetPanel key={target.displayName} id={target.displayName}>
            <TargetCard {...target} />
            <TargetPanelContent>
              <FieldDescription>
                No optional modules for this target.
              </FieldDescription>
            </TargetPanelContent>
          </TargetPanel>
        ))}
      </TargetOverviewList>
    );
  },
  play: async ({ canvas }) => {
    for (const target of mobileTargets) {
      const button = canvas.getByRole("button", {
        name: `Configure modules for ${target.displayName}, ${target.kind}`,
      });

      await expect(button).toHaveAccessibleDescription(
        [target.path, target.origin, target.nameError]
          .filter(Boolean)
          .join(" "),
      );

      for (const message of [target.path, target.origin, target.nameError]) {
        if (!message) continue;

        const text = canvas.getByText(message, { exact: true });

        await expect(text).toBeVisible();
        await expect(text.scrollWidth).toBeLessThanOrEqual(text.clientWidth);
      }
    }
  },
};
