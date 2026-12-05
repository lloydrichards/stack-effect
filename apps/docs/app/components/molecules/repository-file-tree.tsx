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
import { cn } from "~/lib/utils";

export type FileTreeNodeData = {
  readonly name: string;
  readonly change?: "Added" | "Changed" | undefined;
  readonly folderChanges?:
    | Readonly<Record<"Added" | "Changed" | "Removed", number>>
    | undefined;
  readonly path?: string;
  readonly children?: ReadonlyArray<FileTreeNodeData>;
};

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
 * Marks added and changed files. Opens folders for the selected file and
 * scrolls the highlighted folder into view.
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
      className={cn(
        "flex h-full min-h-0 flex-col",
        "[&_[data-slot=tree-row][data-kind]]:border [&_[data-slot=tree-row][data-kind]]:ps-(--tree-row-start-padding) [&_[data-slot=tree-row][data-kind]]:pe-1 [&_[data-slot=tree-row][data-active]]:font-semibold",
        "[&_[data-slot=tree-label]]:truncate [&_[data-slot=tree-label]]:underline-offset-2 [&_[data-slot=tree-row]:hover_[data-slot=tree-label]]:underline",
        "[&_[data-status=Added]]:text-success-text [&_[data-status=Changed]]:text-warning-text",
      )}
    >
      <ScrollArea className="min-h-0 flex-1" viewportClassName="p-2">
        <Tree
          mode="tree"
          indentation={12}
          // Align each child rail with the parent chevron, inside its 1px row border.
          className="[--tree-guide-inset:calc(--spacing(1)_+_1px_-_var(--tree-root-indent))] [--tree-stem-end:-1px]"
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
    className={cn(
      "[--tree-row-depth-inset:calc(var(--tree-depth)_*_var(--tree-indent))] [--tree-row-padding:--spacing(1)] data-[kind=file]:[--tree-row-padding:--spacing(5)]",
      "[--tree-row-start-padding:calc(var(--tree-row-padding)_+_var(--tree-row-depth-inset))]",
      "[--tree-row-anchor:calc(var(--tree-row-depth-inset)_+_var(--tree-row-padding)_+_var(--tree-leading-size)_/_2)] [--tree-row-offset:calc(-1_*_(var(--tree-row-depth-inset)_+_var(--tree-root-indent)))]",
    )}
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
          <Icon aria-hidden="true" className="text-muted-foreground" />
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
          <TreeBranch className="[--tree-elbow-gap:calc(-1_*_--spacing(4))]" />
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
      active && "Highlighted folder",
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
              className="ms-auto me-1.5 size-1.5 shrink-0 rounded-full bg-current"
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
