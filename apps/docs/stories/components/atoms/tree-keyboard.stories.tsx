import type { Meta, StoryObj } from "@storybook/react-vite";
import { FileText, Folder } from "lucide-react";
import { useState } from "react";
import { expect, fireEvent, userEvent } from "storybook/test";
import { Button } from "~/components/atoms/button";
import { Checkbox } from "~/components/atoms/checkbox";
import {
  Tree,
  TreeBranch,
  TreeGroup,
  TreeItem,
  TreeLabel,
  TreeRow,
} from "~/components/atoms/tree";

const FileRow = ({
  name,
  disabled = false,
}: {
  name: string;
  disabled?: boolean;
}) => (
  <TreeItem value={name}>
    <TreeBranch />
    <TreeRow render={<Button variant="ghost" disabled={disabled} />}>
      <FileText aria-hidden="true" />
      <TreeLabel>{name}</TreeLabel>
    </TreeRow>
  </TreeItem>
);

const ControlledDirectory = () => {
  const [expanded, setExpanded] = useState<ReadonlyArray<string>>(["Archive"]);
  const [selected, setSelected] = useState<string>();
  const [allowSelection, setAllowSelection] = useState(true);

  return (
    <div className="flex w-full max-w-sm flex-col gap-3">
      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={allowSelection}
          onCheckedChange={setAllowSelection}
        />
        Allow selection
      </label>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => setSelected(undefined)}
        >
          Clear selection
        </Button>
        <Button size="sm" variant="outline" onClick={() => setExpanded([])}>
          Collapse archive
        </Button>
      </div>
      <p role="status" className="text-sm">
        Selected file: {selected ?? "None"}
      </p>
      <p className="text-sm text-muted-foreground">
        Press Escape inside the tree to collapse Archive.
      </p>
      <Tree
        mode="tree"
        aria-label="Project directory"
        expanded={expanded}
        onExpandedChange={setExpanded}
        value={selected}
        onValueChange={(name) => {
          if (allowSelection) setSelected(name);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setExpanded([]);
        }}
      >
        <TreeItem>
          <TreeRow>
            <TreeLabel>Project files</TreeLabel>
          </TreeRow>
        </TreeItem>
        <FileRow name="Overview.md" />
        <FileRow name="Restricted.md" disabled />
        <TreeItem value="restricted-docs">
          <TreeRow render={<a href="#restricted-docs" aria-disabled="true" />}>
            <TreeLabel>Restricted documentation</TreeLabel>
          </TreeRow>
        </TreeItem>
        <FileRow name="Notes.md" />
        <TreeItem value="Archive" activation="disclose">
          <TreeBranch />
          <TreeRow render={<Button variant="ghost" />}>
            <Folder aria-hidden="true" />
            <TreeLabel>Archive</TreeLabel>
          </TreeRow>
          <TreeGroup>
            <FileRow name="Release.md" />
          </TreeGroup>
        </TreeItem>
      </Tree>
    </div>
  );
};

const meta = {
  id: "atoms-tree-keyboard",
  title: "atoms/Tree/Keyboard Review",
  component: ControlledDirectory,
  tags: ["!dev", "!autodocs"],
} satisfies Meta<typeof ControlledDirectory>;

export default meta;

export const ShouldSkipDisabledRows: StoryObj<typeof meta> = {
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas }) => {
    const overview = canvas.getByRole("treeitem", { name: "Overview.md" });
    const restricted = canvas.getByRole("treeitem", { name: "Restricted.md" });

    const restrictedLink = canvas.getByRole("treeitem", {
      name: "Restricted documentation",
    });

    const notes = canvas.getByRole("treeitem", { name: "Notes.md" });
    const hash = window.location.hash;

    await expect(restricted).toBeDisabled();
    await expect(restrictedLink).toHaveAttribute("aria-disabled", "true");
    overview.focus();
    await userEvent.keyboard("{ArrowDown}");
    await expect(notes).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}");
    await expect(overview).toHaveFocus();
    await fireEvent.click(restrictedLink);
    await expect(restrictedLink).toHaveAttribute("aria-selected", "false");
    await expect(window.location.hash).toBe(hash);
  },
};

export const ShouldTabIntoAnUnvaluedRow: StoryObj<typeof meta> = {
  play: async ({ canvas }) => {
    const collapse = canvas.getByRole("button", { name: "Collapse archive" });
    const firstRow = canvas.getByRole("treeitem", { name: "Project files" });
    const overview = canvas.getByRole("treeitem", { name: "Overview.md" });

    collapse.focus();
    await userEvent.tab();
    await expect(firstRow).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    await expect(overview).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}{Enter}");
    await expect(firstRow).toHaveFocus();
    await expect(firstRow).not.toHaveAttribute("aria-selected");
  },
};

export const ShouldRespectEmptyControlledSelection: StoryObj<typeof meta> = {
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas }) => {
    const notes = canvas.getByRole("treeitem", { name: "Notes.md" });

    const allowSelection = canvas.getByRole("checkbox", {
      name: "Allow selection",
    });

    await userEvent.click(notes);
    await expect(notes).toHaveAttribute("aria-selected", "true");
    await userEvent.click(
      canvas.getByRole("button", { name: "Clear selection" }),
    );
    await expect(notes).toHaveAttribute("aria-selected", "false");
    await userEvent.click(allowSelection);
    await userEvent.click(notes);
    await expect(notes).toHaveAttribute("aria-selected", "false");
  },
};
