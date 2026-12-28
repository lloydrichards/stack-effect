import type { FileTreeNodeData } from "~/components/molecules/repository-file-tree";

export type RepositoryFiles = ReadonlyArray<{
  readonly path: string;
  readonly contents: string;
}>;

export type FileChange = {
  readonly path: string;
  readonly status: "Added" | "Changed" | "Removed";
};

export const compareFiles = (
  before: RepositoryFiles,
  after: RepositoryFiles,
): Array<FileChange> => {
  const previous = new Map(before.map((file) => [file.path, file.contents]));
  const changes: Array<FileChange> = [];

  for (const file of after) {
    if (!previous.has(file.path))
      changes.push({ path: file.path, status: "Added" });
    else if (previous.get(file.path) !== file.contents)
      changes.push({ path: file.path, status: "Changed" });
    previous.delete(file.path);
  }

  for (const path of previous.keys()) changes.push({ path, status: "Removed" });

  return changes;
};

export const fileTree = (
  paths: ReadonlyArray<string>,
  changes: ReadonlyArray<FileChange>,
): ReadonlyArray<FileTreeNodeData> => {
  type MutableNode = {
    name: string;
    path?: string;
    children?: Map<string, MutableNode>;
  };

  const statuses = new Map(
    changes.flatMap(({ path, status }) =>
      status === "Removed" ? [] : [[path, status] as const],
    ),
  );

  const folderChanges = new Map<string, Record<"Added" | "Changed", number>>();

  for (const [path, status] of statuses) {
    let parent = "";

    for (const part of path.split("/").slice(0, -1)) {
      parent = parent ? parent + "/" + part : part;

      const counts = folderChanges.get(parent) ?? {
        Added: 0,
        Changed: 0,
      };

      counts[status]++;
      folderChanges.set(parent, counts);
    }
  }

  const root = new Map<string, MutableNode>();

  for (const path of paths) {
    const parts = path.split("/");
    let level = root;
    parts.forEach((part, index) => {
      const leaf = index === parts.length - 1;

      const current = level.get(part) ?? {
        name: part,
        ...(leaf ? { path } : { children: new Map<string, MutableNode>() }),
      };

      level.set(part, current);

      if (!leaf) level = current.children ?? level;
    });
  }

  const serialize = (
    level: Map<string, MutableNode>,
    prefix = "",
  ): ReadonlyArray<FileTreeNodeData> =>
    Array.from(level.values())
      .sort(
        (left, right) =>
          Number(Boolean(right.children)) - Number(Boolean(left.children)) ||
          left.name.localeCompare(right.name),
      )
      .map(({ name, path, children }) => {
        if (children) {
          return {
            name,
            children: serialize(children, prefix + name + "/"),
            folderChanges: folderChanges.get(prefix + name),
          };
        }

        return path ? { name, path, change: statuses.get(path) } : { name };
      });

  return serialize(root);
};
