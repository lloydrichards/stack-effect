import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent } from "storybook/test";
import { RepositoryFileTree } from "~/components/recipe-builder/repository-file-tree";
import { fileTree } from "~/components/recipe-builder/repository-files";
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
 * Recipe Builder's repository files, built on `ui/FileTree`. Files show
 * whether the Selection adds (A) or changes (M) them, and closed folders
 * summarise the changes inside.
 */
const meta = {
  title: "recipe-builder/RepositoryFileTree",
  component: RepositoryFileTree,
  tags: ["!autodocs"],
  parameters: {
    layout: "padded",
    docs: { source: { code: renderSources["RenderFileTree"] } },
  },
  args: {
    nodes,
    activeFile: "stack.effect.json",
    onSelect: fn(),
  },
  decorators: (Story) => (
    <div className="flex h-96 w-72 flex-col rounded-md border">
      <div className="shrink-0 border-b px-3 py-2 text-xs font-medium text-muted-foreground">
        Files
      </div>
      <Story />
    </div>
  ),
  render: function RenderFileTree(args) {
    const [activeFile, setActiveFile] = useState(args.activeFile);
    return (
      <RepositoryFileTree
        {...args}
        activeFile={activeFile}
        onSelect={(path) => {
          setActiveFile(path);
          args.onSelect(path);
        }}
      />
    );
  },
} satisfies Meta<typeof RepositoryFileTree>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithActiveFolder: Story = {
  args: { activeFolder: "apps/server" },
};

export const ShouldSelectFile: Story = {
  name: "should select a file inside a closed folder",
  tags: ["!dev", "!autodocs"],
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("treeitem", { name: "server" }));
    await userEvent.click(canvas.getByRole("treeitem", { name: "src" }));
    const main = canvas.getByRole("treeitem", { name: "main.ts" });
    await userEvent.click(main);
    await expect(args.onSelect).toHaveBeenCalledWith("apps/server/src/main.ts");
    await expect(main).toHaveAttribute("aria-selected", "true");
  },
};
