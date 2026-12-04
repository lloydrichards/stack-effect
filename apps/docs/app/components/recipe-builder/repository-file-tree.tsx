import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  Folder,
  FolderOpen,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "~/components/atoms/button";
import { ScrollArea } from "~/components/atoms/scroll-area";
import {
  Tree,
  TreeBranch,
  TreeGroup,
  TreeItem,
  TreeLabel,
  TreeRow,
} from "~/components/atoms/tree";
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

    if (!row || !viewport?.clientHeight) return;
    const bounds = row.getBoundingClientRect();
    const frame = viewport.getBoundingClientRect();

    if (bounds.top < frame.top) viewport.scrollTop += bounds.top - frame.top;
    else if (bounds.bottom > frame.bottom)
      viewport.scrollTop += bounds.bottom - frame.bottom;
  }, [activeFolder, folderVisible]);

  return (
    <div
      ref={containerRef}
      className="repository-file-guides flex h-full min-h-0 flex-col"
    >
      <ScrollArea className="min-h-0 flex-1" viewportClassName="p-2">
        <Tree
          mode="tree"
          indentation={12}
          highlightPath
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
        </Tree>
      </ScrollArea>
    </div>
  );
};

const RepositoryFileRow = ({
  kind,
  active,
  description,
  title,
  children,
}: {
  kind: "file" | "folder";
  active?: boolean;
  description?: string | undefined;
  title?: string | undefined;
  children: ReactNode;
}) => (
  <TreeRow
    render={<Button variant="ghost" />}
    data-kind={kind}
    data-active={active ? "" : undefined}
    aria-description={description}
    title={title}
  >
    {({ open }) => {
      if (kind === "file")
        return (
          <>
            <FileCode2 aria-hidden="true" />
            {children}
          </>
        );

      const Chevron = open ? ChevronDown : ChevronRight;
      const Icon = open ? FolderOpen : Folder;

      return (
        <>
          <Chevron aria-hidden="true" />
          <Icon aria-hidden="true" data-folder-icon="" />
          {children}
        </>
      );
    }}
  </TreeRow>
);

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
        <TreeItem key={path} value={path}>
          <TreeBranch />
          <RepositoryFileRow kind="file" description={node.change}>
            <TreeLabel data-status={node.change}>{node.name}</TreeLabel>
            {node.change && (
              <span
                aria-hidden="true"
                data-status={node.change}
                className="ms-auto shrink-0 px-1 font-mono text-xs"
                title={node.change}
              >
                {node.change === "Added" ? "A" : "M"}
              </span>
            )}
          </RepositoryFileRow>
        </TreeItem>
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
      <TreeItem key={path} value={path} activation="disclose">
        <TreeBranch />
        <RepositoryFileRow
          kind="folder"
          description={description || undefined}
          title={summary}
          active={active}
        >
          <TreeLabel data-status={change}>{node.name}</TreeLabel>
          {summary && (
            <span
              aria-hidden="true"
              data-status={change}
              data-folder-status=""
              className="ms-auto me-1.5 size-1.5 shrink-0 rounded-full"
            />
          )}
        </RepositoryFileRow>
        <TreeGroup>
          <RepositoryNodes
            nodes={node.children}
            prefix={path + "/"}
            expanded={expanded}
            activeFolder={activeFolder}
          />
        </TreeGroup>
      </TreeItem>
    );
  });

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
