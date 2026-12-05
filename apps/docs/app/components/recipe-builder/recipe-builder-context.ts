import { createContext, use } from "react";
import type { RecipeBuilderFormApi } from "./form";
import type { useRecipeBuilderUrlState } from "./use-recipe-builder-url-state";
import type { RecipeBuilderWorkerModel } from "./use-recipe-builder-worker";

export const RecipeBuilderFormContext = createContext<
  RecipeBuilderFormApi | undefined
>(undefined);

export type RecipeBuilderCatalogModel = Pick<
  RecipeBuilderWorkerModel,
  | "catalog"
  | "catalogFailed"
  | "catalogOwnersByTargetId"
  | "catalogResult"
  | "compatibilityNotice"
  | "undoCatalogRemoval"
  | "retryCatalog"
>;

export type RecipeBuilderPreviewModel = Pick<
  RecipeBuilderWorkerModel,
  "canPreview" | "previewResult"
>;

export type RecipeBuilderUrlModel = Pick<
  ReturnType<typeof useRecipeBuilderUrlState>,
  | "urlIssue"
  | "shareSearch"
  | "unconfirmedCatalogs"
  | "confirmCatalogs"
  | "setCatalogs"
>;

export const RecipeBuilderCatalogContext = createContext<
  RecipeBuilderCatalogModel | undefined
>(undefined);

export const RecipeBuilderPreviewContext = createContext<
  RecipeBuilderPreviewModel | undefined
>(undefined);

export const RecipeBuilderUrlContext = createContext<
  RecipeBuilderUrlModel | undefined
>(undefined);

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
