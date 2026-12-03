import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent } from "storybook/test";
import {
  FileTree,
  FileTreeFile,
  FileTreeFolder,
  FileTreeFolderContent,
  FileTreeFolderTrigger,
  FileTreeLabel,
  FileTreeStatusMarker,
} from "~/components/atoms/file-tree";

/**
 * A keyboard-navigable tree of folders and files, composed from parts like
 * Accordion. Arrow keys move between rows, ArrowRight and ArrowLeft open and
 * close folders, and Home and End jump to the first and last rows.
 */
const meta = {
  id: "ui-filetree",
  title: "atoms/FileTree",
  component: FileTree,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    "aria-label": "Project files",
    defaultExpanded: ["src"],
    onValueChange: fn(),
    onExpandedChange: fn(),
    className: "w-64",
    children: (
      <>
        <FileTreeFolder value="src">
          <FileTreeFolderTrigger>
            <FileTreeLabel>src</FileTreeLabel>
          </FileTreeFolderTrigger>
          <FileTreeFolderContent>
            <FileTreeFolder value="src/services">
              <FileTreeFolderTrigger>
                <FileTreeLabel>services</FileTreeLabel>
              </FileTreeFolderTrigger>
              <FileTreeFolderContent>
                <FileTreeFile value="src/services/Todos.ts">
                  <FileTreeLabel>Todos.ts</FileTreeLabel>
                </FileTreeFile>
              </FileTreeFolderContent>
            </FileTreeFolder>
            <FileTreeFile value="src/main.ts">
              <FileTreeLabel>main.ts</FileTreeLabel>
            </FileTreeFile>
          </FileTreeFolderContent>
        </FileTreeFolder>
        <FileTreeFile value="package.json">
          <FileTreeLabel>package.json</FileTreeLabel>
        </FileTreeFile>
      </>
    ),
  },
} satisfies Meta<typeof FileTree>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithSelection: Story = {
  args: { defaultValue: "src/main.ts" },
};

/** Mark changed files and summarize the changes inside a folder. */
export const WithStatusMarkers: Story = {
  args: {
    defaultExpanded: [],
    children: (
      <>
        <FileTreeFolder value="src">
          <FileTreeFolderTrigger aria-description="Files inside: 1 added">
            <FileTreeLabel status="added">src</FileTreeLabel>
            <FileTreeStatusMarker status="added" variant="dot" />
          </FileTreeFolderTrigger>
          <FileTreeFolderContent>
            <FileTreeFile value="src/index.ts" aria-description="Added">
              <FileTreeLabel status="added">index.ts</FileTreeLabel>
              <FileTreeStatusMarker status="added">A</FileTreeStatusMarker>
            </FileTreeFile>
          </FileTreeFolderContent>
        </FileTreeFolder>
        <FileTreeFile value="README.md" aria-description="Changed">
          <FileTreeLabel status="changed">README.md</FileTreeLabel>
          <FileTreeStatusMarker status="changed">M</FileTreeStatusMarker>
        </FileTreeFile>
      </>
    ),
  },
};

export const ShouldSelectFile: Story = {
  name: "should select a file when it is clicked",
  tags: ["!dev", "!autodocs"],
  play: async ({ args, canvas }) => {
    const file = canvas.getByRole("treeitem", { name: "main.ts" });
    await userEvent.click(file);
    await expect(args.onValueChange).toHaveBeenCalledWith("src/main.ts");
    await expect(file).toHaveAttribute("aria-selected", "true");
  },
};

export const ShouldNavigateWithKeyboard: Story = {
  name: "should move focus and open folders with the arrow keys",
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas }) => {
    const src = canvas.getByRole("treeitem", { name: "src" });
    await userEvent.tab();
    await expect(src).toHaveFocus();

    await userEvent.keyboard("{ArrowDown}");
    const services = canvas.getByRole("treeitem", { name: "services" });
    await expect(services).toHaveFocus();
    await expect(services).toHaveAttribute("aria-expanded", "false");

    await userEvent.keyboard("{ArrowRight}");
    await expect(services).toHaveAttribute("aria-expanded", "true");
    await userEvent.keyboard("{ArrowRight}");
    await expect(
      canvas.getByRole("treeitem", { name: "Todos.ts" }),
    ).toHaveFocus();

    await userEvent.keyboard("{ArrowLeft}");
    await expect(services).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}");
    await expect(services).toHaveAttribute("aria-expanded", "false");

    await userEvent.keyboard("{End}");
    await expect(
      canvas.getByRole("treeitem", { name: "package.json" }),
    ).toHaveFocus();
    await userEvent.keyboard("{Home}");
    await expect(src).toHaveFocus();
  },
};

/**
 * `FileTreeLabel` colors a row by its change `status`, and `active` marks the folder the current context points at.
 */
export const WithStatus: Story = {
  args: {
    defaultExpanded: ["src"],
    children: (
      <FileTreeFolder value="src">
        <FileTreeFolderTrigger active>
          <FileTreeLabel>src</FileTreeLabel>
        </FileTreeFolderTrigger>
        <FileTreeFolderContent>
          <FileTreeFile value="src/main.ts">
            <FileTreeLabel status="added">main.ts</FileTreeLabel>
          </FileTreeFile>
          <FileTreeFile value="src/Api.ts">
            <FileTreeLabel status="changed">Api.ts</FileTreeLabel>
          </FileTreeFile>
        </FileTreeFolderContent>
      </FileTreeFolder>
    ),
  },
};
