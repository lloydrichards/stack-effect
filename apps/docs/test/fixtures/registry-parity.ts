import type { RecipePreviewInput } from "@repo/domain/Recipe";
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
  telemetry: toRecipePreviewInput({
    ...fullStack,
    config: { ...fullStack.config, telemetry: { metrics: true, logs: true } },
    targets: [
      {
        id: "api",
        kind: "server",
        name: "api",
        modules: ["server-telemetry-otlp"],
      },
      {
        id: "jobs",
        kind: "server",
        name: "jobs",
        modules: ["server-http-api"],
      },
    ],
    developerExperienceModules: [
      "workspace-telemetry-lgtm",
      "workspace-grafana-mcp",
    ],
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
    targets: [
      {
        id: "db",
        kind: "package-db",
        name: "db",
        modules: ["package-db-sqlite"],
      },
    ],
    supportSelections: [],
  }),
} satisfies Record<string, RecipePreviewInput>;

export type RegistryParityCase = keyof typeof registryParityCases;
