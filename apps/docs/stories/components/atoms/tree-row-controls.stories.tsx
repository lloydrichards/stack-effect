import type { Meta, StoryObj } from "@storybook/react-vite";
import { useId, useState } from "react";
import { expect, userEvent } from "storybook/test";
import { Checkbox } from "~/components/atoms/checkbox";
import { Input } from "~/components/atoms/input";
import { Label } from "~/components/atoms/label";
import {
  Tree,
  TreeBranch,
  TreeDisclosure,
  TreeDisclosureGroup,
  TreeDisclosureItem,
  TreeItem,
  TreeLabel,
  TreeRow,
} from "~/components/atoms/tree";

const BranchRules = () => {
  const id = useId();
  const [enabled, setEnabled] = useState(true);

  return (
    <Tree className="w-full max-w-md" mode="list" aria-label="Branch rules">
      <TreeDisclosureItem defaultOpen>
        <TreeBranch />
        <TreeRow>
          <TreeDisclosure aria-label="Production checks" />
          <Checkbox id={id} checked={enabled} onCheckedChange={setEnabled} />
          <TreeLabel render={<Label htmlFor={id} />}>Production</TreeLabel>
          <Input
            aria-label="Production branch pattern"
            className="w-36"
            defaultValue="main"
          />
        </TreeRow>
        <TreeDisclosureGroup aria-label="Required checks">
          <TreeItem>
            <TreeBranch />
            <TreeRow>
              <TreeLabel>Build</TreeLabel>
            </TreeRow>
          </TreeItem>
          <TreeItem>
            <TreeBranch />
            <TreeRow>
              <TreeLabel>Tests</TreeLabel>
            </TreeRow>
          </TreeItem>
        </TreeDisclosureGroup>
      </TreeDisclosureItem>
    </Tree>
  );
};

const meta = {
  id: "atoms-tree-row-controls",
  title: "atoms/Tree/Row Controls Review",
  component: BranchRules,
  tags: ["!dev", "!autodocs"],
} satisfies Meta<typeof BranchRules>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ShouldKeepChevronHitTarget: Story = {
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas }) => {
    const disclosure = canvas.getByRole("button", {
      name: "Production checks",
    });

    const checkbox = canvas.getByRole("checkbox", { name: "Production" });
    const { right, top, height } = disclosure.getBoundingClientRect();

    const hit = disclosure.ownerDocument.elementFromPoint(
      right - 1,
      top + height / 2,
    );

    await expect(hit?.closest("button")).toBe(disclosure);
    await userEvent.click(hit ?? disclosure);
    await expect(disclosure).toHaveAttribute("aria-expanded", "false");
    await expect(checkbox).toBeChecked();

    await userEvent.click(canvas.getByText("Production", { exact: true }));
    await expect(checkbox).not.toBeChecked();
    await expect(disclosure).toHaveAttribute("aria-expanded", "false");
  },
};

export const ShouldKeepNativeKeyboardOrder: Story = {
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas }) => {
    const disclosure = canvas.getByRole("button", {
      name: "Production checks",
    });

    const checkbox = canvas.getByRole("checkbox", { name: "Production" });

    const input = canvas.getByRole("textbox", {
      name: "Production branch pattern",
    });

    const checks = canvas.getByRole("list", { name: "Required checks" });

    await expect(checks.id).toBeTruthy();
    await expect(disclosure).toHaveAttribute("aria-controls", checks.id);
    await userEvent.tab();
    await expect(disclosure).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(
      canvas.queryByRole("list", { name: "Required checks" }),
    ).not.toBeInTheDocument();
    await userEvent.tab();
    await expect(checkbox).toHaveFocus();
    await userEvent.keyboard(" ");
    await expect(checkbox).not.toBeChecked();
    await userEvent.tab();
    await expect(input).toHaveFocus();
    await userEvent.keyboard("{End}{ArrowLeft}X");
    await expect(input).toHaveValue("maiXn");

    await userEvent.clear(input);
    await userEvent.type(input, "main");
    await userEvent.tab({ shift: true });
    await expect(checkbox).toHaveFocus();
    await userEvent.keyboard(" ");
    await userEvent.tab({ shift: true });
    await expect(disclosure).toHaveFocus();
    await userEvent.keyboard(" ");
    const reopened = canvas.getByRole("list", { name: "Required checks" });

    await expect(reopened).toBeVisible();
    await expect(disclosure).toHaveAttribute("aria-controls", reopened.id);
    await expect(disclosure).toHaveFocus();
  },
};
