import { expect, test } from "@effect/vitest";
import { createRef } from "react";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import "../../../app/app.css";
import { Button } from "../../../app/components/atoms/button";
import {
  Tree,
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
