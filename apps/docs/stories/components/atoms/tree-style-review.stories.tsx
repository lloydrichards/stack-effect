import type { Meta, StoryObj } from "@storybook/react-vite";
import { FileText, Folder, FolderOpen } from "lucide-react";
import type { ComponentProps } from "react";
import { expect } from "storybook/test";
import { Button } from "~/components/atoms/button";
import {
  Tree,
  TreeDisclosure,
  TreeDisclosureGroup,
  TreeDisclosureItem,
  TreeBranch,
  TreeGroup,
  TreeItem,
  TreeLabel,
  TreeRow,
} from "~/components/atoms/tree";

type StyleReviewProps = {
  indentation: number;
  rowSize: ComponentProps<typeof TreeRow>["size"];
  guides: boolean;
  mode: "tree" | "list";
};

type Entry = {
  name: string;
  children?: Entry[];
};

const files: Entry[] = [
  {
    name: "guides",
    children: [
      { name: "quickstart.md" },
      { name: "deployment", children: [{ name: "production.md" }] },
    ],
  },
  { name: "README.md" },
];

const DirectoryEntry = ({
  entry,
  rowSize,
  mode,
}: Pick<StyleReviewProps, "rowSize" | "mode"> & { entry: Entry }) => {
  const children = entry.children?.map((child) => (
    <DirectoryEntry
      key={child.name}
      entry={child}
      rowSize={rowSize}
      mode={mode}
    />
  ));

  if (mode === "list" && children) {
    return (
      <TreeDisclosureItem defaultOpen>
        <TreeBranch />
        <TreeRow size={rowSize}>
          <TreeDisclosure aria-label={entry.name} />
          <TreeLabel>{entry.name}</TreeLabel>
        </TreeRow>
        <TreeDisclosureGroup aria-label={entry.name}>
          {children}
        </TreeDisclosureGroup>
      </TreeDisclosureItem>
    );
  }

  return (
    <TreeItem
      value={entry.name}
      activation={entry.children ? "disclose" : undefined}
    >
      <TreeBranch />
      <TreeRow
        render={mode === "tree" ? <Button variant="ghost" /> : undefined}
        size={rowSize}
      >
        {({ open }) => {
          const Icon = entry.children ? (open ? FolderOpen : Folder) : FileText;

          return (
            <>
              <Icon aria-hidden="true" className="size-4" />
              <TreeLabel>{entry.name}</TreeLabel>
            </>
          );
        }}
      </TreeRow>
      {children && <TreeGroup>{children}</TreeGroup>}
    </TreeItem>
  );
};

const StyleReview = ({
  indentation,
  rowSize,
  guides,
  mode,
}: StyleReviewProps) => (
  <Tree
    {...(mode === "tree"
      ? {
          mode,
          defaultExpanded: ["guides", "deployment"],
          defaultValue: "quickstart.md",
        }
      : { mode })}
    guides={guides}
    aria-label="Documentation files"
    className="w-72 max-w-full"
    indentation={indentation}
  >
    {files.map((entry) => (
      <DirectoryEntry
        key={entry.name}
        entry={entry}
        rowSize={rowSize}
        mode={mode}
      />
    ))}
  </Tree>
);

const meta = {
  id: "atoms-tree-style-review",
  title: "atoms/Tree/Style Review",
  component: StyleReview,
  tags: ["!dev", "!autodocs"],
  parameters: { layout: "centered" },
  args: { indentation: 16, rowSize: "default", guides: true, mode: "tree" },
  argTypes: {
    indentation: { control: { type: "number", min: 0, step: 1 } },
    rowSize: { control: "inline-radio", options: ["default", "sm"] },
    guides: { control: "boolean" },
    mode: { control: "inline-radio", options: ["tree", "list"] },
  },
} satisfies Meta<typeof StyleReview>;

export default meta;

type Story = StoryObj<typeof meta>;

const checkGuides: NonNullable<Story["play"]> = async ({ canvas, args }) => {
  const rows = ["guides", "deployment", "production.md"].map((name) =>
    canvas.getByText(name, { exact: true }).closest('[data-slot="tree-row"]'),
  );

  const columns = [];

  for (const [index, row] of rows.entries()) {
    const icon = row?.querySelector("svg");
    const branch = row?.previousElementSibling;

    if (!row || !icon || !branch)
      throw new Error("Expected a row with a leading icon and a branch");

    const bounds = icon.getBoundingClientRect();
    const center = bounds.left + bounds.width / 2;
    const { left } = row.getBoundingClientRect();
    const elbow = getComputedStyle(branch, "::before");
    const stem = getComputedStyle(row, "::after");
    const { left: column } = branch.getBoundingClientRect();

    columns.push({ center, column });

    await expect(elbow.content).toBe(args.guides ? '""' : "none");
    await expect(stem.content).toBe(
      args.guides && index < rows.length - 1 ? '""' : "none",
    );

    if (stem.content !== "none") {
      await expect(left + Number.parseFloat(stem.insetInlineStart)).toBeCloseTo(
        center,
      );
    }
  }

  const [root, branch, leaf] = columns;
  const indent = args.indentation;

  if (!root || !branch || !leaf) throw new Error("Expected three tree levels");

  await expect(branch.center - root.center).toBeCloseTo(indent);
  await expect(leaf.center - branch.center).toBeCloseTo(indent);

  if (args.guides) {
    await expect(branch.column - root.column).toBeCloseTo(indent);
    await expect(leaf.column - branch.column).toBeCloseTo(indent);
    await expect(branch.column).toBeCloseTo(root.center);
    await expect(leaf.column).toBeCloseTo(branch.center);
  }
};

export const ShouldAlignSmallRowGuides: Story = {
  args: { rowSize: "sm", indentation: 8 },
  tags: ["!dev", "!autodocs"],
  play: checkGuides,
};

export const ShouldAlignDisclosureGuides: Story = {
  args: { mode: "list", rowSize: "sm", indentation: 32 },
  tags: ["!dev", "!autodocs"],
  play: checkGuides,
};

export const ShouldKeepIndentationWithGuidesHidden: Story = {
  args: { mode: "list", rowSize: "sm", indentation: 32, guides: false },
  tags: ["!dev", "!autodocs"],
  play: checkGuides,
};
