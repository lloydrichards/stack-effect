import { createContext, type ReactNode, use } from "react";
import { type RecipeBuilderFormApi } from "./form";
import type { useRecipeBuilderUrlState } from "./use-recipe-builder-url-state";
import type { RecipeBuilderWorkerModel } from "./use-recipe-builder-worker";

const RecipeBuilderFormContext = createContext<
  RecipeBuilderFormApi | undefined
>(undefined);

type RecipeBuilderCatalogModel = Pick<
  RecipeBuilderWorkerModel,
  | "catalog"
  | "catalogFailed"
  | "catalogOwnersByTargetId"
  | "catalogResult"
  | "compatibilityNotice"
  | "retryCatalog"
>;

type RecipeBuilderPreviewModel = Pick<
  RecipeBuilderWorkerModel,
  "canPreview" | "previewResult"
>;

type RecipeBuilderUrlModel = Pick<
  ReturnType<typeof useRecipeBuilderUrlState>,
  | "urlIssue"
  | "shareSearch"
  | "unconfirmedCatalogs"
  | "confirmCatalogs"
  | "setCatalogs"
>;

const RecipeBuilderCatalogContext = createContext<
  RecipeBuilderCatalogModel | undefined
>(undefined);

const RecipeBuilderPreviewContext = createContext<
  RecipeBuilderPreviewModel | undefined
>(undefined);

const RecipeBuilderUrlContext = createContext<
  RecipeBuilderUrlModel | undefined
>(undefined);

export const RecipeBuilderState = ({
  form,
  catalog,
  preview,
  url,
  children,
}: {
  readonly form: RecipeBuilderFormApi;
  readonly catalog: RecipeBuilderCatalogModel;
  readonly preview: RecipeBuilderPreviewModel;
  readonly url: RecipeBuilderUrlModel;
  readonly children: ReactNode;
}) => (
  <RecipeBuilderFormContext value={form}>
    <RecipeBuilderCatalogContext value={catalog}>
      <RecipeBuilderPreviewContext value={preview}>
        <RecipeBuilderUrlContext value={url}>
          {children}
        </RecipeBuilderUrlContext>
      </RecipeBuilderPreviewContext>
    </RecipeBuilderCatalogContext>
  </RecipeBuilderFormContext>
);

export const useRecipeBuilderFormContext = () => {
  const form = use(RecipeBuilderFormContext);

  if (form === undefined) {
    throw new Error(
      "useRecipeBuilderFormContext must be used inside RecipeBuilderProvider",
    );
  }

  return form;
};

export const useRecipeBuilderCatalog = () => {
  const catalog = use(RecipeBuilderCatalogContext);

  if (catalog === undefined) {
    throw new Error(
      "useRecipeBuilderCatalog must be used inside RecipeBuilderProvider",
    );
  }

  return catalog;
};

export const useRecipeBuilderPreview = () => {
  const preview = use(RecipeBuilderPreviewContext);

  if (preview === undefined) {
    throw new Error(
      "useRecipeBuilderPreview must be used inside RecipeBuilderProvider",
    );
  }

  return preview;
};

export const useRecipeBuilderUrl = () => {
  const url = use(RecipeBuilderUrlContext);

  if (url === undefined) {
    throw new Error(
      "useRecipeBuilderUrl must be used inside RecipeBuilderProvider",
    );
  }

  return url;
};
