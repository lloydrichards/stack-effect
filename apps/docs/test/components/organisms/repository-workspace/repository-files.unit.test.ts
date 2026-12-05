import { assert, expect, test } from "@effect/vitest";
import {
  compareFiles,
  fileTree,
} from "~/components/organisms/repository-workspace/repository-files";

test("summarizes additions and edits in the generated file tree", () => {
  const file = (path: string, contents = "") => ({
    path,
    contents,
  });

  const before = [
    file("apps/api/main.ts"),
    file("apps/api/old/util.ts"),
    file("README.md"),
  ];

  const after = [
    file("apps/api/main.ts", "updated"),
    file("apps/api/new/util.ts"),
    file("README.md"),
  ];

  const changes = compareFiles(before, after);

  const tree = fileTree(
    after.map(({ path }) => path),
    changes,
  );

  const counts = { Added: 1, Changed: 1 };
  expect(tree).toMatchObject([
    {
      name: "apps",
      folderChanges: counts,
      children: [
        {
          name: "api",
          folderChanges: counts,
          children: [
            {
              name: "new",
              folderChanges: { Added: 1, Changed: 0 },
              children: [{ name: "util.ts", change: "Added" }],
            },
            { name: "main.ts", change: "Changed" },
          ],
        },
      ],
    },
    { name: "README.md", change: undefined },
  ]);
  assert.deepStrictEqual(tree[0]?.folderChanges, counts);
  assert.deepInclude(changes, {
    path: "apps/api/old/util.ts",
    status: "Removed",
  });
});
