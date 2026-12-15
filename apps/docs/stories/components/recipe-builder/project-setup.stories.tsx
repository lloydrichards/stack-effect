import type { Meta, StoryObj } from "@storybook/react-vite";
import { useSelector } from "@tanstack/react-form";
import { Schema } from "effect";
import { ArrowRight } from "lucide-react";
import { expect, fn } from "storybook/test";
import { Button } from "~/components/atoms/button";
import {
  DisclosurePanel,
  DisclosurePanelContent,
  DisclosurePanelMeta,
  DisclosurePanelTrigger,
} from "~/components/atoms/disclosure-panel";
import { CatalogSourcesPanel } from "~/components/recipe-builder/catalog-sources";
import { ProjectName } from "~/components/recipe-builder/form";
import {
  ProjectSetup,
  ProjectSetupPanels,
  ToolingSummary,
} from "~/components/recipe-builder/project-setup";
import { useRecipeBuilderFormContext } from "~/components/recipe-builder/recipe-builder-context";
import {
  ProjectFields,
  ToolingFields,
} from "~/components/recipe-builder/stack-configurator";
import { BuilderStoryState } from "../../../test/components/recipe-builder/builder-story-fixture";
import renderSources from "./project-setup.stories.tsx?story-renders";

const meta = {
  title: "recipe-builder/ProjectSetup",
  tags: ["!autodocs"],
  parameters: {
    layout: "padded",
    controls: { disableSaveFromUI: false },
    docs: { source: { code: renderSources["RenderProjectSetup"] } },
  },
  args: { onContinue: fn() },
  decorators: (Story) => (
    <BuilderStoryState>
      <div className="max-w-xl">
        <Story />
      </div>
    </BuilderStoryState>
  ),
  render: function RenderProjectSetup({ onContinue }) {
    const form = useRecipeBuilderFormContext();

    const canContinue = useSelector(form.store, (state) =>
      Schema.is(ProjectName)(state.values.config.name),
    );

    return (
      <ProjectSetup>
        <ProjectFields />
        <ProjectSetupPanels>
          <DisclosurePanel variant="flush" defaultOpen>
            <DisclosurePanelTrigger
              headingLevel="h3"
              meta={
                <DisclosurePanelMeta>
                  <ToolingSummary />
                </DisclosurePanelMeta>
              }
            >
              Tooling
            </DisclosurePanelTrigger>
            <DisclosurePanelContent>
              <div className="p-4">
                <ToolingFields />
              </div>
            </DisclosurePanelContent>
          </DisclosurePanel>
          <CatalogSourcesPanel />
        </ProjectSetupPanels>
        <Button
          size="xl"
          className="w-full justify-between"
          disabled={!canContinue}
          onClick={onContinue}
        >
          Next: Explore targets <ArrowRight />
        </Button>
      </ProjectSetup>
    );
  },
} satisfies Meta<{ onContinue: () => void }>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Show the default tooling for a new Bun project. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("combobox", { name: "Monorepo" }),
    ).toHaveTextContent("Vite+");
    await expect(
      canvas.queryByText(/is unavailable\. Choose another option\./),
    ).not.toBeInTheDocument();
  },
};

/** Signals can be selected independently and are off by default. */
export const ChooseTelemetrySignals: Story = {
  play: async ({ canvas, userEvent }) => {
    const metrics = canvas.getByRole("checkbox", { name: "Metrics" });
    await expect(metrics).not.toBeChecked();
    await userEvent.click(canvas.getByText("Metrics", { selector: "label" }));
    await expect(metrics).toBeChecked();
    await expect(
      canvas.getByRole("checkbox", { name: "Traces" }),
    ).not.toBeChecked();
    await expect(
      canvas.getByRole("checkbox", { name: "Logs" }),
    ).not.toBeChecked();
  },
};

/** A narrow setup panel stacks the signal choices into separate rows. */
export const NarrowTelemetrySignals: Story = {
  decorators: (Story) => (
    <div className="max-w-xs">
      <Story />
    </div>
  ),
  play: async ({ canvas, userEvent }) => {
    let previousBottom = 0;

    for (const name of ["Traces", "Metrics", "Logs"]) {
      const signal = canvas.getByRole("checkbox", { name });
      const bounds = signal.getBoundingClientRect();
      await expect(bounds.top).toBeGreaterThanOrEqual(previousBottom);
      previousBottom = bounds.bottom;
      await userEvent.click(signal);
      await expect(signal).toBeChecked();
    }

    await expect(canvas.getByRole("checkbox", { name: "Git" })).toBeChecked();
  },
};

/** Selecting Node reveals the package manager next to the other setup fields. */
export const NodePackageManager: Story = {
  name: "Choose a Node package manager",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Node" }));
    await expect(
      canvas.getByRole("combobox", { name: "Package manager" }),
    ).toBeVisible();
  },
};
