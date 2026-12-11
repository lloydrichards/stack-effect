import {
  Blueprint,
  BlueprintNode,
  toAttachedModuleNodeId,
  makeBlueprintEdge,
} from "@repo/domain/Blueprint";
import { ModuleId, TargetIdentity, TargetKind } from "@repo/domain/Catalog";
import type { RecipePreview } from "@repo/domain/Recipe";
import { AsyncResult } from "effect/reactivity";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import {
  initialRecipeBuilderValues,
  type TargetInstance,
  useRecipeBuilderForm,
} from "~/components/recipe-builder/form";
import { RecipeBuilderState } from "~/components/recipe-builder/recipe-builder-state";
import type { RecipeBuilderCatalog } from "~/workers/recipe-builder/domain";
import { clientTargetFixture, recipeCatalogFixture } from "./recipe-fixtures";

const defaultTool = (
  id: string,
  value: string,
  title: string,
  description: string,
): RecipeBuilderCatalog["configuration"]["monorepo"][number] => ({
  id: ModuleId.make(id),
  value,
  title,
  description,
  dependencies: [],
  supportedRuntimes: ["bun", "node", "deno"],
  configurationDefaults: ["bun", "node"],
});

const storyCatalog: RecipeBuilderCatalog = {
  ...recipeCatalogFixture,
  configuration: {
    ...recipeCatalogFixture.configuration,
    monorepo: [
      defaultTool(
        "workspace-monorepo-vite-plus",
        "vite-plus",
        "Vite+",
        "Runs tasks with Vite+.",
      ),
      ...recipeCatalogFixture.configuration.monorepo,
    ],
    lint: [
      defaultTool(
        "workspace-quality-oxlint",
        "oxlint",
        "oxlint",
        "Checks code with oxlint.",
      ),
      ...recipeCatalogFixture.configuration.lint,
    ],
    format: [
      defaultTool(
        "workspace-quality-oxfmt",
        "oxfmt",
        "oxfmt",
        "Formats code with oxfmt.",
      ),
      ...recipeCatalogFixture.configuration.format,
    ],
  },
};

export const generatedFiles: NonNullable<RecipePreview["files"]> = [
  {
    path: "README.md",
    status: "modified",
    contents: "# my-effect-app\n\nInstall the dependencies with bun install.\n",
  },
  {
    path: "apps/web/src/app.tsx",
    status: "created",
    contents: "export const App = () => <main>Hello, Effect!</main>;\n",
  },
  {
    path: "package.json",
    status: "modified",
    contents: '{ "name": "my-effect-app", "workspaces": ["apps/*"] }\n',
  },
];

export const BuilderStoryState = ({
  children,
  withTarget = false,
  targets = withTarget ? [clientTargetFixture] : [],
}: {
  children: ReactNode;
  withTarget?: boolean;
  targets?: ReadonlyArray<TargetInstance>;
}) => {
  const form = useRecipeBuilderForm({ ...initialRecipeBuilderValues, targets });

  const nodes = targets.map(({ kind, name }) => {
    const identity = TargetIdentity.make({ kind: TargetKind.make(kind), name });

    return BlueprintNode.cases.target.make({ id: identity.toKey(), identity });
  });

  const modules = nodes.flatMap((node, index) =>
    (targets[index]?.modules ?? []).map((value) => {
      const moduleId = ModuleId.make(value);

      return BlueprintNode.cases["attached-module"].make({
        targetId: node.id,
        moduleId,
        id: toAttachedModuleNodeId(node.id, moduleId),
      });
    }),
  );

  return (
    <MemoryRouter initialEntries={["/builder"]}>
      <RecipeBuilderState
        form={form}
        catalog={{
          catalog: storyCatalog,
          catalogResult: AsyncResult.success(storyCatalog),
          catalogFailed: false,
          catalogOwnersByTargetId: new Map(),
          compatibilityNotice: undefined,
          undoCatalogRemoval: undefined,
          retryCatalog: () => {},
        }}
        preview={{
          canPreview: true,
          previewResult: AsyncResult.success({
            command: "bunx stack-effect@latest create my-effect-app",
            selection: {
              targets: nodes.map(({ identity }) => ({ identity, modules: [] })),
            },
            blueprint: new Blueprint({
              nodes: [...nodes, ...modules],
              edges: modules.map(({ targetId, id }) =>
                makeBlueprintEdge("owns-module", targetId, id),
              ),
            }),
            files:
              targets.length > 0
                ? generatedFiles
                : generatedFiles.filter(
                    ({ path }) => !path.startsWith("apps/"),
                  ),
          }),
        }}
        url={{
          urlIssue: undefined,
          shareSearch: undefined,
          unconfirmedCatalogs: [],
          confirmCatalogs: () => {},
          setCatalogs: () => {},
        }}
      >
        {children}
      </RecipeBuilderState>
    </MemoryRouter>
  );
};
