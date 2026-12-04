import { expect, test } from "@effect/vitest";
import { createRef } from "react";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import "../../../app/app.css";
import { Button } from "../../../app/components/atoms/button";
import { Checkbox } from "../../../app/components/atoms/checkbox";
import { Input } from "../../../app/components/atoms/input";
import { Label } from "../../../app/components/atoms/label";
import {
  Tree,
  TreeDisclosure,
  TreeDisclosureGroup,
  TreeDisclosureItem,
  TreeGroup,
  TreeItem,
  TreeLabel,
  TreeRow,
} from "../../../app/components/atoms/tree";

test("forwards the ref to the tree root and clears it on unmount", async () => {
  const ref = createRef<HTMLUListElement>();

  const screen = await render(
    <Tree ref={ref} mode="tree" aria-label="Project files" />,
  );

  expect(ref.current).toBe(
    page.getByRole("tree", { name: "Project files" }).element(),
  );
  await screen.unmount();
  expect(ref.current).toBeNull();
});

test("composes state-dependent styles from rendered row buttons", async () => {
  await render(
    <Tree mode="tree" aria-label="Project files" defaultExpanded={["src"]}>
      <TreeItem value="src" activation="disclose">
        <TreeRow
          render={
            <Button
              variant="ghost"
              disabled
              style={({ disabled }) =>
                disabled ? { "--tree-row-padding": "24px" } : undefined
              }
            />
          }
        >
          <TreeLabel>src</TreeLabel>
        </TreeRow>
        <TreeGroup>
          <TreeItem value="src/main.ts">
            <TreeRow
              render={
                <Button
                  variant="ghost"
                  style={({ disabled }) =>
                    disabled ? undefined : { "--tree-row-padding": "36px" }
                  }
                />
              }
            >
              <TreeLabel>main.ts</TreeLabel>
            </TreeRow>
          </TreeItem>
        </TreeGroup>
      </TreeItem>
    </Tree>,
  );

  await expect
    .element(page.getByRole("treeitem", { name: "src" }))
    .toHaveStyle("--tree-row-padding: 24px");
  await expect
    .element(page.getByRole("treeitem", { name: "main.ts" }))
    .toHaveStyle("--tree-row-padding: 36px");
});

test.each(["hidden", "removed"] as const)(
  "skips disabled and %s tree rows in keyboard navigation",
  async (filteredRow) => {
    const directory = (filtered: boolean) => (
      <>
        <Input aria-label="Filter files" />
        <Tree mode="tree" aria-label="Files" value="test-support.ts">
          <TreeItem>
            <TreeRow>
              <TreeLabel>Project files</TreeLabel>
            </TreeRow>
          </TreeItem>
          {!(filtered && filteredRow === "removed") && (
            <TreeItem value="test-support.ts" hidden={filtered}>
              <TreeRow>
                <TreeLabel>test-support.ts</TreeLabel>
              </TreeRow>
            </TreeItem>
          )}
          <TreeItem value="restricted.ts">
            <TreeRow render={<Button disabled />}>
              <TreeLabel>restricted.ts</TreeLabel>
            </TreeRow>
          </TreeItem>
          <TreeItem value="restricted-docs">
            <TreeRow
              render={<a href="#restricted-docs" aria-disabled="true" />}
            >
              <TreeLabel>Restricted documentation</TreeLabel>
            </TreeRow>
          </TreeItem>
          <TreeItem value="index.ts">
            <TreeRow>
              <TreeLabel>index.ts</TreeLabel>
            </TreeRow>
          </TreeItem>
        </Tree>
      </>
    );

    const screen = await render(directory(false));
    const filter = page.getByRole("textbox", { name: "Filter files" });
    const heading = page.getByRole("treeitem", { name: "Project files" });
    const index = page.getByRole("treeitem", { name: "index.ts" });

    await filter.click();
    await userEvent.tab();
    await expect
      .element(page.getByRole("treeitem", { name: "test-support.ts" }))
      .toHaveFocus();
    await filter.click();
    await screen.rerender(directory(true));
    await userEvent.tab();
    await expect.element(heading).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(index).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}{Enter}");
    await expect.element(heading).toHaveFocus();
    await expect.element(heading).not.toHaveAttribute("aria-selected");

    const restricted = page.getByRole("treeitem", {
      name: "Restricted documentation",
    });

    const hash = window.location.hash;
    restricted
      .element()
      .dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true }),
      );
    await expect.element(restricted).toHaveAttribute("aria-selected", "false");
    expect(window.location.hash).toBe(hash);
  },
);

test("clears a controlled selection and waits for the caller to set it again", async () => {
  const directory = (value: string | undefined) => (
    <Tree mode="tree" aria-label="Files" value={value}>
      <TreeItem value="index.ts">
        <TreeRow>
          <TreeLabel>index.ts</TreeLabel>
        </TreeRow>
      </TreeItem>
    </Tree>
  );

  const screen = await render(directory("index.ts"));
  const file = page.getByRole("treeitem", { name: "index.ts" });
  await expect.element(file).toHaveAttribute("aria-selected", "true");
  await screen.rerender(directory(undefined));
  await expect.element(file).toHaveAttribute("aria-selected", "false");
  await file.click();
  await expect.element(file).toHaveAttribute("aria-selected", "false");
});

test("keeps the list disclosure clickable beside native checkbox and input controls", async () => {
  await render(
    <Tree mode="list" aria-label="Branch rules">
      <TreeDisclosureItem defaultOpen>
        <TreeRow>
          <TreeDisclosure aria-label="Production checks" />
          <Checkbox id="production-checks" defaultChecked />
          <TreeLabel render={<Label htmlFor="production-checks" />}>
            Production
          </TreeLabel>
          <Input aria-label="Branch pattern" defaultValue="main" />
        </TreeRow>
        <TreeDisclosureGroup aria-label="Required checks">
          <TreeItem>
            <TreeRow>
              <TreeLabel>Build</TreeLabel>
            </TreeRow>
          </TreeItem>
        </TreeDisclosureGroup>
      </TreeDisclosureItem>
    </Tree>,
  );

  const disclosure = page.getByRole("button", { name: "Production checks" });
  const checkbox = page.getByRole("checkbox", { name: "Production" });
  const input = page.getByRole("textbox", { name: "Branch pattern" });
  const checks = page.getByRole("list", { name: "Required checks" });
  const { clientWidth, clientHeight } = disclosure.element();

  await userEvent.tab();
  await expect.element(disclosure).toHaveFocus();
  await disclosure.click({
    position: { x: clientWidth - 1, y: clientHeight / 2 },
  });
  await expect.element(checks).not.toBeInTheDocument();
  await expect.element(checkbox).toBeChecked();

  await userEvent.tab();
  await expect.element(checkbox).toHaveFocus();
  await userEvent.keyboard(" ");
  await expect.element(checkbox).not.toBeChecked();
  await userEvent.tab();
  await expect.element(input).toHaveFocus();
  await userEvent.keyboard("{End}{ArrowLeft}X");
  await expect.element(input).toHaveValue("maiXn");

  await page.getByText("Production", { exact: true }).click();
  await expect.element(checkbox).toBeChecked();
  await expect.element(disclosure).toHaveAttribute("aria-expanded", "false");
  await disclosure.click();
  await expect.element(checks).toBeVisible();
  await expect
    .element(disclosure)
    .toHaveAttribute("aria-controls", checks.element().id);
});
