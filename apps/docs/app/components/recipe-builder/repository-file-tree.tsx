import { useEffect, useRef, useState } from "react";
import {
  FileTree,
  FileTreeFile,
  FileTreeFolder,
  FileTreeFolderContent,
  FileTreeFolderTrigger,
  FileTreeLabel,
  FileTreeStatusMarker,
} from "~/components/atoms/file-tree";
import { ScrollArea } from "~/components/atoms/scroll-area";
import type { FileTreeNodeData } from "./repository-files";

export const RepositoryFileTreeHeader = () => (
  <div className="shrink-0 border-b px-3 py-2 text-xs font-medium text-muted-foreground">
    Files
  </div>
);

type RepositoryFileTreeProps = {
  activeFolder?: string | undefined;
  readonly activeFile: string;
  readonly nodes: ReadonlyArray<FileTreeNodeData>;
  readonly onSelect: (path: string) => void;
};

/**
 * The generated repository's files, marked with what the Selection adds or
 * changes. Opens the folders that hold the selected file and the active
 * target, and scrolls the active target's folder into view.
 */
export const RepositoryFileTree = ({
  activeFolder,
  activeFile,
  nodes,
  onSelect,
}: RepositoryFileTreeProps) => {
  const containerRef = useRef<HTMLDivElement>(null);

  const [expanded, setExpanded] = useState<ReadonlyArray<string>>([
    "apps",
    "packages",
  ]);

  useEffect(() => {
    if (activeFile) setExpanded((current) => withFolders(current, activeFile));
  }, [activeFile]);

  useEffect(() => {
    if (activeFolder)
      setExpanded((current) => withFolders(current, activeFolder + "/"));
  }, [activeFolder]);

  const folderVisible = activeFolder
    ? withFolders(expanded, activeFolder) === expanded
    : false;

  useEffect(() => {
    if (!activeFolder || !folderVisible) return;

    const row = containerRef.current?.querySelector<HTMLElement>(
      `[data-value="${CSS.escape(activeFolder)}"]`,
    );

    const viewport = row?.closest<HTMLElement>(
      '[data-slot="scroll-area-viewport"]',
    );

    if (!row || !viewport || !viewport.clientHeight) return;
    const bounds = row.getBoundingClientRect();
    const frame = viewport.getBoundingClientRect();

    if (bounds.top < frame.top) viewport.scrollTop += bounds.top - frame.top;
    else if (bounds.bottom > frame.bottom)
      viewport.scrollTop += bounds.bottom - frame.bottom;
  }, [activeFolder, folderVisible]);

  return (
    <div ref={containerRef} className="flex h-full min-h-0 flex-col">
      <ScrollArea className="min-h-0 flex-1" viewportClassName="p-2">
        <FileTree
          aria-label="Generated files"
          value={activeFile}
          onValueChange={onSelect}
          expanded={expanded}
          onExpandedChange={setExpanded}
        >
          <RepositoryNodes
            nodes={nodes}
            prefix=""
            expanded={expanded}
            activeFolder={activeFolder}
          />
        </FileTree>
      </ScrollArea>
    </div>
  );
};

const RepositoryNodes = ({
  nodes,
  prefix,
  expanded,
  activeFolder,
}: {
  readonly nodes: ReadonlyArray<FileTreeNodeData>;
  readonly prefix: string;
  readonly expanded: ReadonlyArray<string>;
  readonly activeFolder: string | undefined;
}) =>
  nodes.map((node) => {
    const path = node.path ?? prefix + node.name;

    if (!node.children)
      return (
        <FileTreeFile key={path} value={path} aria-description={node.change}>
          <FileTreeLabel status={toStatus(node.change)}>
            {node.name}
          </FileTreeLabel>
          {node.change && (
            <FileTreeStatusMarker
              status={toStatus(node.change)}
              title={node.change}
            >
              {node.change === "Added" ? "A" : "M"}
            </FileTreeStatusMarker>
          )}
        </FileTreeFile>
      );

    // Closed folders summarise the changes inside them.
    const counts = expanded.includes(path) ? undefined : node.folderChanges;

    const summary = counts
      ? Object.entries(counts)
          .filter(([, count]) => count > 0)
          .map(([status, count]) => count + " " + status.toLowerCase())
          .join(", ")
      : undefined;

    const change = counts
      ? counts.Changed || counts.Removed
        ? "Changed"
        : "Added"
      : undefined;

    const active = path === activeFolder;

    const description = [
      active && "Active target folder",
      summary && "Files inside: " + summary,
    ]
      .filter(Boolean)
      .join(". ");

    return (
      <FileTreeFolder key={path} value={path}>
        <FileTreeFolderTrigger
          aria-description={description || undefined}
          title={summary}
          active={active}
        >
          <FileTreeLabel status={toStatus(change)}>{node.name}</FileTreeLabel>
          {summary && (
            <FileTreeStatusMarker status={toStatus(change)} variant="dot" />
          )}
        </FileTreeFolderTrigger>
        <FileTreeFolderContent>
          <RepositoryNodes
            nodes={node.children}
            prefix={path + "/"}
            expanded={expanded}
            activeFolder={activeFolder}
          />
        </FileTreeFolderContent>
      </FileTreeFolder>
    );
  });

const toStatus = (change: FileTreeNodeData["change"]) =>
  change === "Changed" ? "changed" : change === "Added" ? "added" : undefined;

/** Adds every folder above `path`, keeping the same array when none are new. */
const withFolders = (
  expanded: ReadonlyArray<string>,
  path: string,
): ReadonlyArray<string> => {
  const parts = path.split("/");

  const folders = parts
    .slice(0, -1)
    .map((_, index) => parts.slice(0, index + 1).join("/"))
    .filter((folder) => !expanded.includes(folder));

  return folders.length ? [...expanded, ...folders] : expanded;
};
