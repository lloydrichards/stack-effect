import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { FileCode2 } from "lucide-react";
import { useState } from "react";
import { Empty, EmptyDescription, EmptyMedia } from "~/components/atoms/empty";
import { Spinner } from "~/components/atoms/spinner";
import { RepositoryWorkspace } from "~/components/organisms/repository-workspace";
import {
  compareFiles,
  type FileChange,
  type RepositoryFiles,
} from "~/components/organisms/repository-workspace/repository-files";
import { useRecipeBuilderPreview } from "./recipe-builder-context";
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
    files: RepositoryFiles | undefined;
    changes: Array<FileChange>;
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

  const placeholder =
    files === undefined ? (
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
    ) : (
      <Empty className="min-h-80">
        <EmptyMedia variant="icon">
          <FileCode2 />
        </EmptyMedia>
        <EmptyDescription>
          The preview completed without generating any files.
        </EmptyDescription>
      </Empty>
    );

  return (
    <RepositoryWorkspace
      highlightedFolder={activeFolder}
      files={files}
      changes={snapshot.changes}
      placeholder={placeholder}
    />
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
