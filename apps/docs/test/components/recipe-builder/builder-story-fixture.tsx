import { Blueprint, BlueprintNode } from "@repo/domain/Blueprint";
import { TargetIdentity, TargetKind } from "@repo/domain/Catalog";
import { AsyncResult } from "effect/reactivity";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import {
  initialRecipeBuilderValues,
  useRecipeBuilderForm,
} from "~/components/recipe-builder/form";
import { RecipeBuilderState } from "~/components/recipe-builder/recipe-builder-context";
import type { Files } from "~/components/recipe-builder/repository-files";
import { clientTargetFixture, recipeCatalogFixture } from "./recipe-fixtures";

export const generatedFiles: Files = [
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
}: {
  children: ReactNode;
  withTarget?: boolean;
}) => {
  const targets = withTarget ? [clientTargetFixture] : [];
  const form = useRecipeBuilderForm({ ...initialRecipeBuilderValues, targets });
  const nodes = targets.map(({ kind, name }) => {
    const identity = TargetIdentity.make({ kind: TargetKind.make(kind), name });
    return BlueprintNode.cases.target.make({ id: identity.toKey(), identity });
  });

  return (
    <MemoryRouter initialEntries={["/builder"]}>
      <RecipeBuilderState
        form={form}
        catalog={{
          catalog: recipeCatalogFixture,
          catalogResult: AsyncResult.success(recipeCatalogFixture),
          catalogFailed: false,
          catalogOwnersByTargetId: new Map(),
          compatibilityNotice: undefined,
          retryCatalog: () => {},
        }}
        preview={{
          canPreview: true,
          previewResult: AsyncResult.success({
            command: "bunx stack-effect@latest create my-effect-app",
            selection: {
              targets: nodes.map(({ identity }) => ({ identity, modules: [] })),
            },
            blueprint: new Blueprint({ nodes, edges: [] }),
            files: withTarget
              ? generatedFiles
              : generatedFiles.filter(({ path }) => !path.startsWith("apps/")),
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
