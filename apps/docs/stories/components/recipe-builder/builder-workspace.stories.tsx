import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { BuilderWorkspace } from "~/components/recipe-builder/builder-workspace";
import { BuilderStoryState } from "../../../test/components/recipe-builder/builder-story-fixture";

const meta = {
  title: "recipe-builder/BuilderWorkspace",
  component: BuilderWorkspace,
  tags: ["!autodocs"],
  parameters: { layout: "padded", controls: { disableSaveFromUI: false } },
} satisfies Meta<typeof BuilderWorkspace>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Start a new recipe with project setup beside the generated repository. */
export const Default: Story = {
  decorators: (Story) => (
    <BuilderStoryState>
      <Story />
    </BuilderStoryState>
  ),
};

/** Edit a recipe next to its generated repository and CLI command. */
export const TargetsAndFiles: Story = {
  name: "Review targets alongside generated files",
  decorators: (Story) => (
    <BuilderStoryState withTarget>
      <Story />
    </BuilderStoryState>
  ),
  play: async ({ canvas, userEvent }) => {
    const repository = canvas.getByRole("button", {
      name: /Generated repository/,
    });

    await expect(repository).toBeVisible();
    await expect(
      canvas.getByRole("heading", { name: "Your targets" }),
    ).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "Edit setup" }));
    await waitFor(() =>
      expect(
        canvas.getByRole("heading", { name: "Set up your project" }),
      ).toHaveFocus(),
    );
    await expect(repository).toBeVisible();

    await userEvent.click(
      canvas.getByRole("button", { name: "Next: Explore targets" }),
    );
    await waitFor(() =>
      expect(
        canvas.getByRole("heading", { name: "Targets and files" }),
      ).toHaveFocus(),
    );
    await expect(
      canvas.getByRole("button", { name: "Copy command" }),
    ).toBeEnabled();
  },
};

export const KeyboardStepNavigation: Story = {
  ...Default,
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, userEvent }) => {
    const steps = within(
      canvas.getByRole("navigation", { name: "Builder steps" }),
    );

    const setup = steps.getByRole("button", { name: "Project setup" });
    const targets = steps.getByRole("button", { name: "Targets & files" });
    const name = canvas.getByRole("textbox", { name: "Project name" });
    const next = canvas.getByRole("button", { name: "Next: Explore targets" });

    await expect(setup).toHaveAttribute("aria-current", "step");
    await userEvent.clear(name);
    await expect(targets).toBeDisabled();
    await expect(next).toBeDisabled();
    await userEvent.tab({ shift: true });
    await expect(setup).toHaveFocus();

    await userEvent.type(name, "my-effect-app");
    await expect(targets).toBeEnabled();
    await expect(next).toBeEnabled();
    await userEvent.tab({ shift: true });
    await expect(targets).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(targets).toHaveAttribute("aria-current", "step");
    await expect(setup).not.toHaveAttribute("aria-current");
    await waitFor(() =>
      expect(
        canvas.getByRole("heading", { name: "Targets and files" }),
      ).toHaveFocus(),
    );

    await userEvent.tab({ shift: true });
    await userEvent.tab({ shift: true });
    await expect(setup).toHaveFocus();
    await userEvent.keyboard(" ");
    await expect(setup).toHaveAttribute("aria-current", "step");
    await waitFor(() =>
      expect(
        canvas.getByRole("heading", { name: "Set up your project" }),
      ).toHaveFocus(),
    );
  },
};

/** With every telemetry signal off, the exporter stays inactive until you enable a signal and add it again. */
export const InactiveServerExporter: Story = {
  decorators: (Story) => (
    <BuilderStoryState
      targets={[
        {
          id: "api",
          kind: "server",
          name: "api",
          modules: ["server-telemetry-otlp"],
        },
      ]}
    >
      <Story />
    </BuilderStoryState>
  ),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(/OTLP: server\/api.*inactive.*re-add the exporter/),
    ).toBeVisible();
  },
};
