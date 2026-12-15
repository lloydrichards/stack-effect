import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import {
  RepositoryPlaceholder,
  RepositoryWorkspace,
} from "~/components/organisms/repository-workspace";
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

  return (
    <RepositoryWorkspace
      highlightedFolder={activeFolder}
      files={files}
      changes={snapshot.changes}
      placeholder={
        <RepositoryPlaceholder
          busy={files === undefined && canPreview && previewResult.waiting}
        >
          {files === undefined
            ? previewStatusMessage(previewResult, canPreview)
            : "The preview completed without generating any files."}
        </RepositoryPlaceholder>
      }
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
        "The repository preview is unavailable. Check the project settings and try again.",
    )
    .orElse(() => "Generating the repository preview…");
};
