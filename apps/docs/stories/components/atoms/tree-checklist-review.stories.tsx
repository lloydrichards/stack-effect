import { CheckboxGroup } from "@base-ui/react/checkbox-group";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useId } from "react";
import { expect, userEvent } from "storybook/test";
import { Checkbox } from "~/components/atoms/checkbox";
import { Label } from "~/components/atoms/label";
import {
  Tree,
  TreeDisclosure,
  TreeDisclosureGroup,
  TreeDisclosureItem,
  TreeBranch,
  TreeItem,
  TreeLabel,
  TreeRow,
} from "~/components/atoms/tree";

const permissions = [
  { value: "read", label: "Read deployments" },
  { value: "create", label: "Create deployments" },
  { value: "rollback", label: "Roll back deployments" },
];

const permissionValues = permissions.map(({ value }) => value);

const DeploymentPermissions = () => {
  const id = useId();

  return (
    <CheckboxGroup
      aria-label="Project permissions"
      allValues={permissionValues}
      defaultValue={["read"]}
    >
      <Tree
        className="w-full max-w-sm"
        mode="list"
        aria-label="Permission categories"
      >
        <TreeDisclosureItem defaultOpen>
          <TreeBranch />
          <TreeRow>
            <TreeDisclosure aria-label="Deployment permissions" />
            <Checkbox id={id} parent />
            <TreeLabel render={<Label htmlFor={id} />}>
              All deployment permissions
            </TreeLabel>
          </TreeRow>
          <TreeDisclosureGroup aria-label="Deployment permissions">
            {permissions.map(({ value, label }) => {
              const checkboxId = `${id}-${value}`;

              return (
                <TreeItem key={value}>
                  <TreeBranch />
                  <TreeRow>
                    <Checkbox id={checkboxId} value={value} />
                    <TreeLabel render={<Label htmlFor={checkboxId} />}>
                      {label}
                    </TreeLabel>
                  </TreeRow>
                </TreeItem>
              );
            })}
          </TreeDisclosureGroup>
        </TreeDisclosureItem>
      </Tree>
    </CheckboxGroup>
  );
};

const meta = {
  id: "atoms-tree-checklist-review",
  title: "atoms/Tree/Checklist Review",
  component: DeploymentPermissions,
  tags: ["!dev", "!autodocs"],
} satisfies Meta<typeof DeploymentPermissions>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ShouldKeepGroupSelectionAcrossDisclosure: Story = {
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas }) => {
    const disclosure = canvas.getByRole("button", {
      name: "Deployment permissions",
    });

    const parent = canvas.getByRole("checkbox", {
      name: "All deployment permissions",
    });

    const read = canvas.getByRole("checkbox", { name: "Read deployments" });
    const create = canvas.getByRole("checkbox", { name: "Create deployments" });

    const rollback = canvas.getByRole("checkbox", {
      name: "Roll back deployments",
    });

    await expect(parent).toBePartiallyChecked();
    await expect(read).toBeChecked();
    await expect(create).not.toBeChecked();
    await expect(rollback).not.toBeChecked();

    await userEvent.click(disclosure);
    await expect(read).not.toBeInTheDocument();
    await expect(parent).toBePartiallyChecked();

    await userEvent.tab();
    await expect(parent).toHaveFocus();
    await userEvent.keyboard(" ");
    await expect(parent).toBeChecked();
    await expect(disclosure).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(disclosure);
    await expect(
      canvas.getByRole("checkbox", { name: "Read deployments" }),
    ).toBeChecked();
    await expect(
      canvas.getByRole("checkbox", { name: "Create deployments" }),
    ).toBeChecked();
    await expect(
      canvas.getByRole("checkbox", { name: "Roll back deployments" }),
    ).toBeChecked();

    await userEvent.click(
      canvas.getByText("Roll back deployments", { exact: true }),
    );
    await expect(parent).toBePartiallyChecked();
    await expect(
      canvas.getByRole("checkbox", { name: "Roll back deployments" }),
    ).not.toBeChecked();
  },
};
