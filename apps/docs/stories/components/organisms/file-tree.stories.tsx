import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent } from "storybook/test";
import {
  FileTree,
  type FileTreeNodeData,
} from "~/components/organisms/file-tree";

const nodes: ReadonlyArray<FileTreeNodeData> = [
  {
    name: "apps",
    children: [
      {
        name: "server",
        folderChanges: { Added: 2, Changed: 0, Removed: 0 },
        children: [
          { name: "main.ts", path: "apps/server/main.ts", change: "Added" },
          { name: "Api.ts", path: "apps/server/Api.ts", change: "Added" },
        ],
      },
    ],
  },
  {
    name: "packages",
    children: [
      {
        name: "domain",
        folderChanges: { Added: 1, Changed: 1, Removed: 0 },
        children: [
          {
            name: "Todo.ts",
            path: "packages/domain/Todo.ts",
            change: "Added",
          },
          {
            name: "package.json",
            path: "packages/domain/package.json",
            change: "Changed",
          },
        ],
      },
    ],
  },
  { name: "package.json", path: "package.json", change: "Changed" },
  { name: "stack.effect.json", path: "stack.effect.json" },
];

/**
 * The keyboard-navigable tree of generated files in Recipe Builder. Folders
 * collapse to a change summary; files show their Added or Changed status.
 */
const meta = {
  title: "organisms/FileTree",
  component: FileTree,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    nodes,
    selectedPath: undefined,
    onSelect: fn(),
  },
  decorators: (Story) => (
    <div className="w-72">
      <Story />
    </div>
  ),
  render: function Render(args) {
    const [selectedPath, setSelectedPath] = useState(args.selectedPath);
    return (
      <FileTree
        {...args}
        selectedPath={selectedPath}
        onSelect={(path) => {
          setSelectedPath(path);
          args.onSelect(path);
        }}
      />
    );
  },
} satisfies Meta<typeof FileTree>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithSelection: Story = {
  args: { selectedPath: "packages/domain/Todo.ts" },
};

export const WithActiveFolder: Story = {
  args: { activeFolder: "apps/server" },
};

export const ShouldSelectFile: Story = {
  name: "should select a file when it is clicked",
  tags: ["!dev", "!autodocs"],
  play: async ({ args, canvas }) => {
    // Only top-level folders start open.
    await userEvent.click(canvas.getByRole("treeitem", { name: /server/ }));
    await userEvent.click(canvas.getByRole("treeitem", { name: /main\.ts/ }));
    await expect(args.onSelect).toHaveBeenCalledWith("apps/server/main.ts");
    await expect(
      canvas.getByRole("treeitem", { name: /main\.ts/ }),
    ).toHaveAttribute("aria-selected", "true");
  },
};
