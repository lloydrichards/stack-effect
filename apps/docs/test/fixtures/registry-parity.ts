import {
  RecipeTargetString,
  type RecipePreviewInput,
} from "@repo/domain/Recipe";
import { Schema } from "effect";
import { toRecipePreviewInput } from "../../app/components/recipe-builder/form";
import { fullStackRecipeFixture } from "../components/recipe-builder/recipe-fixtures";

const fullStack = { ...fullStackRecipeFixture, gitEnabled: false };

export const registryParityCases = {
  bun: toRecipePreviewInput(fullStack),
  node: toRecipePreviewInput({
    ...fullStack,
    config: {
      ...fullStack.config,
      runtime: { _tag: "node", packageManager: "npm" },
    },
  }),
  deno: toRecipePreviewInput({
    ...fullStack,
    config: {
      name: "deno-preview",
      runtime: { _tag: "deno" },
      typescript: "6",
      monorepo: undefined,
      lint: undefined,
      format: undefined,
      test: "vitest",
    },
    databaseTarget: Schema.decodeSync(RecipeTargetString)(
      "package-db/db:package-db-sqlite",
    ),
    targets: [],
    supportSelections: [],
  }),
} satisfies Record<string, RecipePreviewInput>;

export type RegistryParityCase = keyof typeof registryParityCases;
