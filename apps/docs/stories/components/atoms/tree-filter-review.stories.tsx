import type { Meta, StoryObj } from "@storybook/react-vite";
import { useId, useState } from "react";
import { expect, userEvent } from "storybook/test";
import { Input } from "~/components/atoms/input";
import { Label } from "~/components/atoms/label";
import {
  Tree,
  TreeGroup,
  TreeItem,
  TreeLabel,
  TreeRow,
} from "~/components/atoms/tree";

const files = ["client.ts", "test-support.ts", "config.ts"];

const FilteredDirectory = ({
  filteredRows,
}: {
  filteredRows: "remove" | "hide";
}) => {
  const filterId = useId();
  const [query, setQuery] = useState("");

  const [selected, setSelected] = useState("test-support.ts");

  const matching = files.filter((name) =>
    name.includes(query.trim().toLowerCase()),
  );

  const rows = filteredRows === "hide" ? files : matching;

  return (
    <div className="flex w-full max-w-xs flex-col gap-2">
      <Label htmlFor={filterId}>Filter files</Label>
      <Input
        id={filterId}
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
      />
      {matching.length === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          No matching files.
        </p>
      ) : (
        <Tree
          mode="tree"
          indentation={12}
          aria-label="Filtered files"
          defaultExpanded={["src"]}
          value={selected}
          onValueChange={setSelected}
        >
          <TreeItem value="src" activation="disclose">
            <TreeRow>
              <TreeLabel>src</TreeLabel>
            </TreeRow>
            <TreeGroup>
              {rows.map((name) => (
                <TreeItem
                  key={name}
                  value={name}

                  hidden={!matching.includes(name)}
                >
                  <TreeRow>
                    <TreeLabel>{name}</TreeLabel>
                  </TreeRow>
                </TreeItem>
              ))}
            </TreeGroup>
          </TreeItem>
        </Tree>
      )}
    </div>
  );
};

const meta = {
  id: "atoms-tree-filter-review",
  title: "atoms/Tree/Filter Review",
  component: FilteredDirectory,
  tags: ["!dev", "!autodocs"],
  args: { filteredRows: "remove" },
  argTypes: {
    filteredRows: { control: "inline-radio", options: ["remove", "hide"] },
  },
} satisfies Meta<typeof FilteredDirectory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ShouldNavigateFilteredFiles: Story = {
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas }) => {
    const filter = canvas.getByRole("textbox", { name: "Filter files" });
    const folder = canvas.getByRole("treeitem", { name: "src" });

    await userEvent.type(filter, "c");
    await userEvent.tab();
    await expect(folder).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    await expect(
      canvas.getByRole("treeitem", { name: "client.ts" }),
    ).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    await expect(
      canvas.getByRole("treeitem", { name: "config.ts" }),
    ).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}");
    await expect(
      canvas.getByRole("treeitem", { name: "client.ts" }),
    ).toHaveFocus();

    await userEvent.clear(filter);
    await userEvent.type(filter, "config");
    await userEvent.tab();
    await expect(folder).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    await expect(
      canvas.getByRole("treeitem", { name: "config.ts" }),
    ).toHaveFocus();
  },
};

export const ShouldSkipMountedHiddenFiles: Story = {
  ...ShouldNavigateFilteredFiles,
  args: { filteredRows: "hide" },
};
