"use client";

import { ChevronDown, FileCode2 } from "lucide-react";
import { useId, useMemo, useState } from "react";
import {
  DisclosurePanel,
  DisclosurePanelContent,
  DisclosurePanelTrigger,
} from "~/components/atoms/disclosure-panel";
import { Empty, EmptyDescription, EmptyMedia } from "~/components/atoms/empty";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "~/components/atoms/resizable";
import { Spinner } from "~/components/atoms/spinner";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "~/components/atoms/tabs";
import { cn } from "~/lib/utils";
import type { HighlightedSource } from "../../lib/syntax-highlighter";
import { RepositoryFileTree } from "./repository-file-tree";
import { fileTree, type Files, type FileChange } from "./repository-files";
import { useHighlightedSource } from "./use-highlighted-source";

export const GeneratedRepository = ({
  files,
  changes,
  activeFolder,
  busy = false,
  statusMessage,
}: {
  readonly files?: Files | undefined;
  readonly changes: FileChange[];
  readonly activeFolder?: string | undefined;
  readonly busy?: boolean;
  readonly statusMessage?: string | undefined;
}) => {
  return (
    <DisclosurePanel defaultOpen>
      <DisclosurePanelTrigger
        meta={
          files && (
            <span className="font-mono text-xs text-muted-foreground">
              {files.length} {files.length === 1 ? "file" : "files"}
            </span>
          )
        }
      >
        Generated repository
      </DisclosurePanelTrigger>
      <DisclosurePanelContent keepMounted>
        {files === undefined ? (
          <Empty
            className="min-h-80"
            role="status"
            aria-live="polite"
            aria-busy={busy}
          >
            <EmptyMedia variant="icon">
              {busy ? <Spinner /> : <FileCode2 />}
            </EmptyMedia>
            <EmptyDescription>{statusMessage}</EmptyDescription>
          </Empty>
        ) : files.length === 0 ? (
          <>
            <LatestFileChanges changes={changes} />
            <Empty className="min-h-80">
              <EmptyMedia variant="icon">
                <FileCode2 />
              </EmptyMedia>
              <EmptyDescription>
                The preview completed without generating any files.
              </EmptyDescription>
            </Empty>
          </>
        ) : (
          <RepositoryWorkspace
            activeFolder={activeFolder}
            files={files}
            changes={changes}
          />
        )}
      </DisclosurePanelContent>
    </DisclosurePanel>
  );
};

const LatestFileChanges = ({
  changes,
  onSelect,
}: {
  changes: FileChange[];
  onSelect?: (path: string) => void;
}) => {
  if (!changes.length) return null;
  return (
    <details className="group border-b bg-background">
      <summary className="flex min-h-10 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-xs focus-visible:outline-ring">
        <span className="font-medium">Latest changes</span>
        <span className="text-muted-foreground" aria-live="polite">
          {(["Added", "Changed", "Removed"] as const)
            .flatMap((status) => {
              const count = changes.filter(
                (change) => change.status === status,
              ).length;
              return count ? [`${count} ${status.toLowerCase()}`] : [];
            })
            .join(" · ")}
        </span>
        <ChevronDown
          aria-hidden="true"
          className="ms-auto size-4 group-open:rotate-180"
        />
      </summary>
      <ul
        aria-label="Latest file changes"
        className="max-h-48 overflow-auto border-t px-3 py-1 text-xs"
      >
        {changes.map(({ path, status }) => (
          <li key={path} className="flex items-baseline gap-2 py-1">
            <span className="w-14 shrink-0 text-muted-foreground">
              {status}
            </span>
            {status === "Removed" ? (
              <span className="break-all font-mono text-muted-foreground">
                {path}
              </span>
            ) : (
              <button
                type="button"
                className="break-all text-left font-mono text-primary hover:underline focus-visible:underline"
                onClick={() => onSelect?.(path)}
              >
                {path}
              </button>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
};

const RepositoryWorkspace = ({
  activeFolder,
  files,
  changes,
}: {
  readonly files: Files;
  activeFolder?: string | undefined;
  readonly changes: FileChange[];
}) => {
  const [mobilePane, setMobilePane] = useState("files");
  const [selectedFile, setSelectedFile] = useState("");
  const activeFile = files.some((file) => file.path === selectedFile)
    ? selectedFile
    : (files.find((file) => file.path === "README.md")?.path ??
      files.find((file) => file.path === "stack.effect.json")?.path ??
      files[0]?.path ??
      "");
  const tree = useMemo(
    () =>
      fileTree(
        files.map((file) => file.path),
        changes,
      ),
    [files, changes],
  );
  const source =
    files.find((file) => file.path === activeFile)?.contents ??
    "// Select a file to inspect its generated contents";
  const highlightedSource = useHighlightedSource(activeFile, source);

  return (
    <>
      <LatestFileChanges
        changes={changes}
        onSelect={(path) => {
          setSelectedFile(path);
          setMobilePane("preview");
        }}
      />
      <div className="hidden h-[max(10rem,calc(100dvh-18rem))] lg:block">
        <ResizablePanelGroup orientation="horizontal">
          <ResizablePanel defaultSize="25%" minSize="18%">
            <RepositoryFileTree
              activeFolder={activeFolder}
              activeFile={activeFile}
              nodes={tree}
              onSelect={setSelectedFile}
              showHeading
            />
          </ResizablePanel>
          <ResizableHandle withHandle />
          <ResizablePanel defaultSize="75%" minSize="35%">
            <SourceEditor
              activeFile={activeFile}
              highlightedSource={highlightedSource}
            />
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>
      <Tabs
        value={mobilePane}
        onValueChange={setMobilePane}
        className="lg:hidden"
      >
        <TabsList className="w-full" aria-label="Repository view">
          <TabsTrigger value="files">Files</TabsTrigger>
          <TabsTrigger value="preview">Preview</TabsTrigger>
        </TabsList>
        <TabsContent
          value="files"
          keepMounted
          className="flex h-[60vh] min-h-80 max-h-120 flex-col overflow-hidden"
        >
          <RepositoryFileTree
            activeFolder={activeFolder}
            activeFile={activeFile}
            nodes={tree}
            onSelect={(path) => {
              setSelectedFile(path);
              setMobilePane("preview");
            }}
          />
        </TabsContent>
        <TabsContent
          value="preview"
          keepMounted
          className="flex h-[60vh] min-h-80 max-h-120 flex-col overflow-hidden"
        >
          <SourceEditor
            activeFile={activeFile}
            highlightedSource={highlightedSource}
          />
        </TabsContent>
      </Tabs>
    </>
  );
};

type SourceEditorProps = {
  readonly activeFile: string;
  readonly highlightedSource: HighlightedSource;
};

const SourceEditor = ({ activeFile, highlightedSource }: SourceEditorProps) => {
  const editorLabelId = useId();
  return (
    <div className="flex h-full min-w-0 flex-col bg-code-block">
      <div
        id={editorLabelId}
        className="flex min-w-0 items-center border-b bg-background px-3 py-2 font-mono text-xs"
      >
        <FileCode2 className="mr-2 shrink-0 text-primary" />
        <span className="truncate" title={activeFile}>
          {activeFile || "No file selected"}
        </span>
      </div>
      <pre
        className="min-h-0 flex-1 overflow-auto p-4 font-terminal text-xs leading-6"
        role="region"
        aria-labelledby={editorLabelId}
        tabIndex={0}
      >
        <code>
          <HighlightedSourceCode source={highlightedSource} />
        </code>
      </pre>
    </div>
  );
};

const HighlightedSourceCode = ({
  source,
}: {
  readonly source: HighlightedSource;
}) => {
  return source.map((line, lineIndex) => (
    <span key={lineIndex} className="block min-h-6">
      {line.map((token, tokenIndex) => (
        <span
          key={`${tokenIndex}-${token.content.slice(0, 8)}`}
          className={cn(
            "text-(--shiki-light) dark:text-(--shiki-dark)",
            fontStyleClass(token.fontStyle),
          )}
          style={{ "--shiki-light": token.light, "--shiki-dark": token.dark }}
        >
          {token.content}
        </span>
      ))}
    </span>
  ));
};

// Shiki font style bit flags: 1 italic, 2 bold, 4 underline.
const fontStyleClass = (fontStyle = 0) =>
  cn(
    fontStyle & 1 && "italic",
    fontStyle & 2 && "font-bold",
    fontStyle & 4 && "underline",
  );
