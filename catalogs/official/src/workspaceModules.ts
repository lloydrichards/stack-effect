import type { MarkdownGuideLink } from "@repo/domain/Catalog";
import * as Catalog from "@stack-effect/author";
import { contribution } from "./inputs";
import { workspaceGuideSection } from "./workspaceGuides";

/** Use the same workspace reference for each module and its root dependency. */
export const workspaceModules = (workspace: Catalog.TargetRef) => {
  const root = workspace.named("root");

  const define = (
    id: string,
    options: {
      readonly title: string;
      readonly description: string;
      readonly contributions: ReadonlyArray<Catalog.ContributionInput>;
      readonly nextSteps?: ReadonlyArray<string>;
    },
  ) => ({
    id,
    options: {
      ...options,
      visibility: "internal",
      on: [workspace],
      supportedRuntimes: Catalog.allRuntimes,
    } satisfies Catalog.ModuleOptions<ReadonlyArray<Catalog.ContributionInput>>,
    dependency: Catalog.requiresModule(id, { on: root }),
  });

  return {
    workspaceEffectApis: (
      featureId: string,
      title: string,
      modules: readonly [string, ...Array<string>],
    ) =>
      define(`workspace-${featureId}-effect-apis`, {
        title,
        description:
          "Allow the unstable Effect APIs this feature uses in the workspace TypeScript config",
        contributions: [
          contribution["tsconfig-effect-unstable-apis"]({
            path: Catalog.targetPath("packages/config-typescript/base.json"),
            modules,
          }),
        ],
      }),
    workspaceGuide: (
      guide: typeof MarkdownGuideLink.Type,
      sectionId: string,
      title: string,
      source: string | Catalog.TemplateRef,
    ) =>
      define(`workspace-${sectionId}-guide`, {
        title,
        description: `Add the feature's instructions to the workspace ${guide.label.toLowerCase()} guide`,
        contributions: [workspaceGuideSection(guide, sectionId, source)],
        nextSteps: [`Read .docs/${guide.path} in the workspace root.`],
      }),
  };
};
