import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, waitFor, within } from "storybook/test";
import {
  RepositoryFileTree,
  RepositoryFileTreeHeader,
} from "~/components/molecules/repository-file-tree";
import { fileTree } from "~/components/organisms/repository-workspace/repository-files";
import renderSources from "./repository-file-tree.stories.tsx?story-renders";

const nodes = fileTree(
  [
    "apps/server/src/main.ts",
    "apps/server/src/Api.ts",
    "apps/server/package.json",
    "packages/domain/src/Todo.ts",
    "packages/domain/package.json",
    "package.json",
    "stack.effect.json",
  ],
  [
    { path: "apps/server/src/main.ts", status: "Added" },
    { path: "apps/server/src/Api.ts", status: "Added" },
    { path: "packages/domain/src/Todo.ts", status: "Added" },
    { path: "packages/domain/package.json", status: "Changed" },
    { path: "package.json", status: "Changed" },
  ],
);

/**
 * Repository files, composed with `Tree`. Files show
 * whether the preview adds (A) or changes (M) them. Set `activeFile` to select a file
 * and expand its parent folders. Use `activeFolder` to highlight a separate folder.
 */
const meta = {
  id: "recipe-builder-repositoryfiletree",
  title: "molecules/RepositoryFileTree",
  component: RepositoryFileTree,
  argTypes: {
    activeFile: {
      name: "Initial file",
      control: "select",
      options: [
        "stack.effect.json",
        "package.json",
        "apps/server/src/main.ts",
        "packages/domain/src/Todo.ts",
      ],
    },
    activeFolder: {
      control: "select",
      options: ["", "apps/server", "packages/domain"],
    },
    nodes: { control: false },
    onSelect: { control: false },
  },
  parameters: {
    layout: "padded",
    docs: { source: { code: renderSources["RenderFileTree"] } },
  },
  args: {
    nodes,
    activeFile: "stack.effect.json",
    onSelect: fn(),
  },
  decorators: (Story, { args }) => (
    <div className="flex h-96 w-72 flex-col rounded-md border">
      <RepositoryFileTreeHeader />
      <Story key={args.activeFile} />
    </div>
  ),
  render: function RenderFileTree(args) {
    const [selectedFile, setSelectedFile] = useState(args.activeFile);

    return (
      <RepositoryFileTree
        {...args}
        activeFile={selectedFile}
        onSelect={(path) => {
          setSelectedFile(path);
          args.onSelect(path);
        }}
      />
    );
  },
} satisfies Meta<typeof RepositoryFileTree>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Start at the root manifest to compare change counts on collapsed folders. */
export const Default: Story = {};

/** Highlight the server folder while keeping the manifest selected. */
export const WithActiveFolder: Story = {
  args: { activeFolder: "apps/server" },
};

/** Follow the guides to a file selected inside a nested folder. */
export const WithActiveFile: Story = {
  args: { activeFile: "apps/server/src/main.ts" },
};

export const ShouldSelectFile: Story = {
  name: "should open folders and select a file with the keyboard",
  tags: ["!dev", "!autodocs"],
  play: async ({ args, canvas, userEvent }) => {
    const server = canvas.getByRole("treeitem", { name: "server" });
    server.focus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    const src = canvas.getByRole("treeitem", { name: "src" });
    await expect(src).toHaveFocus();

    await userEvent.keyboard("{ArrowRight}{ArrowRight}{ArrowDown}");
    const main = canvas.getByRole("treeitem", { name: "main.ts" });
    await expect(main).toHaveFocus();
    await expect(args.onSelect).not.toHaveBeenCalled();

    await userEvent.keyboard("{Enter}");
    await expect(args.onSelect).toHaveBeenCalledWith("apps/server/src/main.ts");
    await expect(main).toHaveAttribute("aria-selected", "true");

    const api = canvas.getByRole("treeitem", { name: "Api.ts" });
    const incoming = main.previousElementSibling;
    const sibling = api.previousElementSibling;
    const fileIcon = main.querySelector("svg");
    const folderChevron = src.querySelector("svg");

    if (!incoming || !sibling || !fileIcon || !folderChevron)
      throw new Error("Expected the file guides and row icons");

    const stem = getComputedStyle(src, "::after");
    const elbow = getComputedStyle(incoming, "::before");
    const branch = incoming.getBoundingClientRect();
    const chevron = folderChevron.getBoundingClientRect();

    await expect(stem.content).toBe('""');
    await expect(stem.borderInlineStartColor).toBe(elbow.borderBlockEndColor);
    await expect(
      getComputedStyle(sibling, "::before").borderBlockEndColor,
    ).not.toBe(elbow.borderBlockEndColor);
    await expect(branch.left).toBeCloseTo(chevron.left + chevron.width / 2);
    await expect(branch.right).toBeCloseTo(
      fileIcon.getBoundingClientRect().left,
    );
    await expect(
      src.getBoundingClientRect().bottom -
        Number.parseFloat(getComputedStyle(src).borderBlockEndWidth) -
        Number.parseFloat(stem.insetBlockEnd),
    ).toBeCloseTo(sibling.getBoundingClientRect().top);

    await expect(main).toHaveAccessibleDescription("Added");
    await expect(within(main).getByText("A", { exact: true })).toBeVisible();

    const folderBranch = src.previousElementSibling;

    if (!folderBranch) throw new Error("Expected the folder guide");

    const highlightedColor = elbow.borderBlockEndColor;

    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}");
    await expect(src).toHaveFocus();
    await expect(src).toHaveAttribute("aria-expanded", "false");
    await expect(src).not.toHaveAttribute("aria-selected");
    await expect(main).not.toBeInTheDocument();
    await expect(
      getComputedStyle(folderBranch, "::before").borderBlockEndColor,
    ).toBe(highlightedColor);
    await expect(stem.content).toBe("none");
    await expect(args.onSelect).toHaveBeenCalledTimes(1);

    await userEvent.keyboard("{ArrowRight}{ArrowRight}{ArrowDown}");
    const reopened = canvas.getByRole("treeitem", { name: "main.ts" });
    await expect(reopened).toHaveFocus();
    await expect(reopened).toHaveAttribute("aria-selected", "true");

    const changed = canvas.getByText("M", { exact: true });
    await expect(changed).toBeVisible();
    await expect(
      changed.closest('[role="treeitem"]'),
    ).toHaveAccessibleDescription("Changed");
  },
};

export const ShouldUpdateScrollbarOnFolderToggle: Story = {
  tags: ["!dev", "!autodocs"],
  args: {
    activeFile: "README.md",
    nodes: fileTree(
      [
        "README.md",
        ...Array.from(
          { length: 24 },
          (_, index) => `apps/route-${index + 1}.tsx`,
        ),
      ],
      [],
    ),
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const folder = canvas.getByRole("treeitem", { name: "apps" });

    const scrollbar = () =>
      canvasElement.querySelector('[data-slot="scroll-area-scrollbar"]');

    await waitFor(() => expect(scrollbar()).toBeVisible());

    await userEvent.click(folder);
    await expect(folder).toHaveAttribute("aria-expanded", "false");
    await waitFor(() => expect(scrollbar()).not.toBeInTheDocument());

    await userEvent.click(folder);
    await expect(folder).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(scrollbar()).toBeVisible());
  },
};
