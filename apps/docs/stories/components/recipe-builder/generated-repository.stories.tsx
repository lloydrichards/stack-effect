import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { MINIMAL_VIEWPORTS } from "storybook/viewport";
import { GeneratedRepository } from "~/components/recipe-builder/generated-repository";
import { generatedFiles } from "../../../test/components/recipe-builder/builder-story-fixture";

const meta = {
  title: "recipe-builder/GeneratedRepository",
  component: GeneratedRepository,
  parameters: {
    layout: "padded",
    viewport: {
      options: {
        mobile: MINIMAL_VIEWPORTS.mobile2,
        desktop: {
          name: "Desktop",
          styles: { width: "1440px", height: "900px" },
        },
      },
    },
  },
  args: {
    activeFolder: "apps/web/src",
    files: generatedFiles,
    changes: [
      { path: "apps/web/src/app.tsx", status: "Added" },
      { path: "README.md", status: "Changed" },
    ],
  },
} satisfies Meta<typeof GeneratedRepository>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Inspect the selected file beside the file tree and latest changes. */
export const SplitPanes: Story = {
  name: "Inspect files beside their source",
  globals: { viewport: { value: "desktop", isRotated: false } },
};

/** Selecting a file switches the mobile repository to its Preview tab. */
export const MobilePreview: Story = {
  name: "Open a file in the mobile preview",
  globals: { viewport: { value: "mobile", isRotated: false } },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("treeitem", { name: /app\.tsx/ }));
    await expect(canvas.getByRole("tab", { name: "Preview" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const preview = within(canvas.getByRole("tabpanel", { name: "Preview" }));
    await expect(
      preview.getByRole("region", { name: "apps/web/src/app.tsx" }),
    ).toHaveTextContent("Hello, Effect!");
  },
};
