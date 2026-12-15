import * as Catalog from "@stack-effect/author";

/** Define the workspace module that owns a feature's Effect allow-list entries. */
export const workspaceEffectApis = (
  featureId: string,
  title: string,
  modules: readonly [string, ...Array<string>],
  workspace?: Catalog.TargetRef,
) => {
  const id = `workspace-${featureId}-effect-apis`;

  const options = {
    title,
    description:
      "Allow the unstable Effect APIs this feature uses in the workspace TypeScript config",
    visibility: "internal",
    on: [workspace ?? "workspace"],
    supportedRuntimes: ["bun", "node", "deno"],
    contributions: [
      {
        _tag: "tsconfig-effect-unstable-apis",
        path: Catalog.targetPath("packages/config-typescript/base.json"),
        modules,
      },
    ],
  } satisfies Catalog.ModuleOptions<ReadonlyArray<Catalog.ContributionInput>>;

  return {
    id,
    options,
    dependency: {
      _tag: "required-module" as const,
      target: { kind: "workspace", name: "root" },
      moduleId: id,
    },
  };
};
