import { useMemo, useState } from "react";
import {
  fileTree,
  type FileChange,
  type RepositoryFiles,
} from "./repository-files";
import { useHighlightedSource } from "./use-highlighted-source";

export const useRepositoryFiles = (
  files: RepositoryFiles,
  changes: ReadonlyArray<FileChange>,
) => {
  const [selectedFile, selectFile] = useState("");

  const file =
    files.find(({ path }) => path === selectedFile) ??
    files.find(({ path }) => path === "README.md") ??
    files.find(({ path }) => path === "stack.effect.json") ??
    files[0];

  const activeFile = file?.path ?? "";

  const tree = useMemo(
    () =>
      fileTree(
        files.map(({ path }) => path),
        changes,
      ),
    [files, changes],
  );

  const highlightedSource = useHighlightedSource(
    activeFile,
    file?.contents ?? "// Select a file to inspect its generated contents",
  );

  return { activeFile, tree, selectFile, highlightedSource };
};
