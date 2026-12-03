import type { ReactNode } from "react";
import type { RecipeBuilderFormApi } from "./form";
import {
  RecipeBuilderCatalogContext,
  type RecipeBuilderCatalogModel,
  RecipeBuilderFormContext,
  RecipeBuilderPreviewContext,
  type RecipeBuilderPreviewModel,
  RecipeBuilderUrlContext,
  type RecipeBuilderUrlModel,
} from "./recipe-builder-context";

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
