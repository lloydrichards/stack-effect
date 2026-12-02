import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { FileCode2 } from "lucide-react";
import { useState } from "react";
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
  GeneratedRepository,
  LatestFileChanges,
  RepositoryFilePreview,
  useRepositoryFiles,
} from "./generated-repository";
import { useRecipeBuilderPreview } from "./recipe-builder-context";
import { RepositoryFileTree } from "./repository-file-tree";
import { compareFiles, type FileChange, type Files } from "./repository-files";
import type { RecipeBuilderWorkerModel } from "./use-recipe-builder-worker";

export const RepositoryExplorer = ({
  activeFolder,
}: {
  activeFolder?: string | undefined;
}) => {
  const { canPreview, previewResult } = useRecipeBuilderPreview();
  const preview = Option.getOrUndefined(AsyncResult.value(previewResult));
  const files = preview?.files;
  const [snapshot, setSnapshot] = useState<{
    files: Files | undefined;
    changes: FileChange[];
  }>({ files, changes: [] });
  if (
    files &&
    files !== snapshot.files &&
    AsyncResult.isSuccess(previewResult) &&
    !previewResult.waiting
  ) {
    const changes = snapshot.files ? compareFiles(snapshot.files, files) : [];
    setSnapshot({
      files,
      changes: changes.length ? changes : snapshot.changes,
    });
  }
  const busy = canPreview && previewResult.waiting;
  return (
    <GeneratedRepository fileCount={files?.length}>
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
          <EmptyDescription>
            {previewStatusMessage(previewResult, canPreview)}
          </EmptyDescription>
        </Empty>
      ) : files.length === 0 ? (
        <>
          <LatestFileChanges changes={snapshot.changes} />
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
          changes={snapshot.changes}
        />
      )}
    </GeneratedRepository>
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
  const { activeFile, tree, selectFile, highlightedSource } =
    useRepositoryFiles(files, changes);
  const openPreview = (path: string) => {
    selectFile(path);
    setMobilePane("preview");
  };

  return (
    <>
      <LatestFileChanges changes={changes} onSelect={openPreview} />
      <div className="hidden h-[max(10rem,calc(100dvh-18rem))] lg:block">
        <ResizablePanelGroup orientation="horizontal">
          <ResizablePanel defaultSize="25%" minSize="18%">
            <div className="flex h-full min-h-0 flex-col">
              <div className="shrink-0 border-b px-3 py-2 text-xs font-medium text-muted-foreground">
                Files
              </div>
              <RepositoryFileTree
                activeFolder={activeFolder}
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
            onSelect={openPreview}
          />
        </TabsContent>
        <TabsContent
          value="preview"
          keepMounted
          className="flex h-[60vh] min-h-80 max-h-120 flex-col overflow-hidden"
        >
          <RepositoryFilePreview
            activeFile={activeFile}
            highlightedSource={highlightedSource}
          />
        </TabsContent>
      </Tabs>
    </>
  );
};

const previewStatusMessage = (
  result: RecipeBuilderWorkerModel["previewResult"],
  canPreview: boolean,
) => {
  if (!canPreview)
    return "Complete the Selection to generate the repository preview.";

  return AsyncResult.builder(result)
    .onInterrupt(() => "Generating the repository preview…")
    .onFailure(
      () =>
        "The repository preview is unavailable. Review the error above and try again.",
    )
    .orElse(() => "Generating the repository preview…");
};
