import { FileCode2 } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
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
import {
  RepositoryFileTree,
  RepositoryFileTreeHeader,
} from "~/components/molecules/repository-file-tree";
import {
  GeneratedRepository,
  RepositoryFilePreview,
} from "./repository-workspace/generated-repository";
import type {
  FileChange,
  RepositoryFiles,
} from "./repository-workspace/repository-files";
import { useRepositoryFiles } from "./repository-workspace/use-repository-files";

/** Explain why files are unavailable. Set busy while the first preview runs. */
export const RepositoryPlaceholder = ({
  busy = false,
  children,
}: {
  busy?: boolean;
  children: ReactNode;
}) => (
  <Empty className="min-h-80" role="status" aria-busy={busy}>
    <EmptyMedia variant="icon">{busy ? <Spinner /> : <FileCode2 />}</EmptyMedia>
    <EmptyDescription>{children}</EmptyDescription>
  </Empty>
);

type RepositoryWorkspaceProps = {
  /** Use undefined before files are available and an empty array once a repository is known to be empty. */
  files: RepositoryFiles | undefined;
  changes: ReadonlyArray<FileChange>;
  highlightedFolder?: string | undefined;
  /** Use RepositoryPlaceholder to explain a missing or empty preview. */
  placeholder?: ReactNode;
};

export const RepositoryWorkspace = ({
  highlightedFolder,
  files,
  changes,
  placeholder,
}: RepositoryWorkspaceProps) => (
  <GeneratedRepository fileCount={files?.length}>
    {files?.length ? (
      <RepositoryContents
        highlightedFolder={highlightedFolder}
        files={files}
        changes={changes}
      />
    ) : (
      placeholder
    )}
  </GeneratedRepository>
);

const RepositoryContents = ({
  highlightedFolder,
  files,
  changes,
}: {
  files: RepositoryFiles;
  highlightedFolder?: string | undefined;
  changes: ReadonlyArray<FileChange>;
}) => {
  const [mobilePane, setMobilePane] = useState("files");
  const [wrap, setWrap] = useState(false);
  const desktopPanes = useRef<HTMLDivElement>(null);
  const desktopPreviewHeader = useRef<HTMLDivElement>(null);
  const mobilePreview = useRef<HTMLPreElement>(null);
  const focusPreviewOnOpen = useRef(false);

  const { activeFile, tree, selectFile, source, highlightedSource } =
    useRepositoryFiles(files, changes);

  const openFromMobileTree = (path: string) => {
    focusPreviewOnOpen.current =
      document.activeElement?.matches('[role="treeitem"]:focus-visible') ===
      true;
    selectFile(path);
    setMobilePane("preview");
  };

  useLayoutEffect(() => {
    if (mobilePane !== "preview" || !focusPreviewOnOpen.current) return;

    focusPreviewOnOpen.current = false;
    mobilePreview.current?.focus();
  }, [mobilePane]);

  useLayoutEffect(() => {
    const panes = desktopPanes.current;
    const header = desktopPreviewHeader.current;

    if (!panes || !header) return;

    // The resize panels lay out independently, and a long path can wrap as they resize.
    const alignHeaders = () => {
      const { height } = header.getBoundingClientRect();
      panes.style.setProperty("--repository-header-height", `${height}px`);
    };

    alignHeaders();
    const observer = new ResizeObserver(alignHeaders);
    observer.observe(header, { box: "border-box" });

    return () => observer.disconnect();
  }, []);

  return (
    <div className="bg-background text-foreground">
      <div
        ref={desktopPanes}
        className="hidden h-[max(10rem,calc(100dvh-18rem))] lg:block"
      >
        <ResizablePanelGroup orientation="horizontal">
          <ResizablePanel defaultSize="25%" minSize="18%">
            <div className="flex h-full min-h-0 flex-col">
              <RepositoryFileTreeHeader />
              <RepositoryFileTree
                activeFolder={highlightedFolder}
                activeFile={activeFile}
                nodes={tree}
                onSelect={selectFile}
              />
            </div>
          </ResizablePanel>
          <ResizableHandle withHandle />
          <ResizablePanel defaultSize="75%" minSize="35%">
            <RepositoryFilePreview
              activeFile={activeFile}
              source={source}
              highlightedSource={highlightedSource}
              wrap={wrap}
              onWrapChange={setWrap}
              headerRef={desktopPreviewHeader}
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
            activeFolder={highlightedFolder}
            activeFile={activeFile}
            nodes={tree}
            onSelect={openFromMobileTree}
          />
        </TabsContent>
        <TabsContent
          value="preview"
          keepMounted
          className="flex h-[60vh] min-h-80 max-h-120 flex-col overflow-hidden"
        >
          <RepositoryFilePreview
            activeFile={activeFile}
            source={source}
            highlightedSource={highlightedSource}
            wrap={wrap}
            onWrapChange={setWrap}
            codeRef={mobilePreview}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
};
