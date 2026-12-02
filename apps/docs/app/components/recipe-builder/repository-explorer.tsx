import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { GeneratedRepository } from "./generated-repository";
import { useRecipeBuilderPreview } from "./recipe-builder-context";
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
  return (
    <GeneratedRepository
      activeFolder={activeFolder}
      files={files}
      changes={snapshot.changes}
      busy={canPreview && previewResult.waiting}
      statusMessage={
        files === undefined
          ? previewStatusMessage(previewResult, canPreview)
          : undefined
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
        "The repository preview is unavailable. Review the error above and try again.",
    )
    .orElse(() => "Generating the repository preview…");
};
