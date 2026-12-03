import { expect, test } from "@effect/vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import {
  FileTree,
  FileTreeFile,
  FileTreeFolder,
  FileTreeFolderContent,
  FileTreeFolderTrigger,
} from "../../../app/components/atoms/file-tree";

test("applies state-dependent styles to folder and file rows", async () => {
  await render(
    <FileTree aria-label="Project files" defaultExpanded={["src"]}>
      <FileTreeFolder value="src">
        <FileTreeFolderTrigger
          disabled
          style={({ disabled }) =>
            disabled ? { "--tree-indent": "24px" } : undefined
          }
        >
          src
        </FileTreeFolderTrigger>
        <FileTreeFolderContent>
          <FileTreeFile
            value="src/main.ts"
            style={({ disabled }) =>
              disabled ? undefined : { "--tree-indent": "36px" }
            }
          >
            main.ts
          </FileTreeFile>
        </FileTreeFolderContent>
      </FileTreeFolder>
    </FileTree>,
  );

  await expect
    .element(page.getByRole("treeitem", { name: "src" }))
    .toHaveStyle("--tree-indent: 24px");
  await expect
    .element(page.getByRole("treeitem", { name: "main.ts" }))
    .toHaveStyle("--tree-indent: 36px");
});
