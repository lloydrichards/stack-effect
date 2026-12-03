import { type ReactNode, useMemo } from "react";
import { RecipeBuilderState } from "./recipe-builder-context";
import { useRecipeBuilderUrlState } from "./use-recipe-builder-url-state";
import { useRecipeBuilderWorker } from "./use-recipe-builder-worker";

export const RecipeBuilderProvider = ({
  children,
}: {
  readonly children: ReactNode;
}) => {
  const urlState = useRecipeBuilderUrlState();
  const worker = useRecipeBuilderWorker(urlState.form, urlState.workerEnabled);

  const catalog = useMemo(
    () => ({
      catalog: worker.catalog,
      catalogFailed: worker.catalogFailed,
      catalogOwnersByTargetId: worker.catalogOwnersByTargetId,
      catalogResult: worker.catalogResult,
      compatibilityNotice: worker.compatibilityNotice,
      retryCatalog: worker.retryCatalog,
    }),
    [
      worker.catalog,
      worker.catalogFailed,
      worker.catalogOwnersByTargetId,
      worker.catalogResult,
      worker.compatibilityNotice,
      worker.retryCatalog,
    ],
  );

  const preview = useMemo(
    () => ({
      canPreview: worker.canPreview,
      previewResult: worker.previewResult,
    }),
    [worker.canPreview, worker.previewResult],
  );

  const url = useMemo(
    () => ({
      urlIssue: urlState.urlIssue,
      shareSearch: urlState.shareSearch,
      unconfirmedCatalogs: urlState.unconfirmedCatalogs,
      confirmCatalogs: urlState.confirmCatalogs,
      setCatalogs: urlState.setCatalogs,
    }),
    [
      urlState.urlIssue,
      urlState.shareSearch,
      urlState.unconfirmedCatalogs,
      urlState.confirmCatalogs,
      urlState.setCatalogs,
    ],
  );

  return (
    <RecipeBuilderState
      form={urlState.form}
      catalog={catalog}
      preview={preview}
      url={url}
    >
      {children}
    </RecipeBuilderState>
  );
};
