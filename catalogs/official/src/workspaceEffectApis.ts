import type { ModuleInput } from "@stack-effect/author/Define";

/** Define the workspace module that owns a feature's Effect allow-list entries. */
export const workspaceEffectApis = (
  featureId: string,
  title: string,
  modules: readonly [string, ...Array<string>],
) => {
  const id = `workspace-${featureId}-effect-apis`;

  const module: ModuleInput = {
    id,
    title,
    description:
      "Allow the unstable Effect APIs this feature uses in the workspace TypeScript config",
    visibility: "internal",
    supportedOn: [{ _tag: "kind", kind: "workspace" }],
    supportedRuntimes: ["bun", "node", "deno"],
    dependencies: [],
    contributions: [
      {
        _tag: "tsconfig-effect-unstable-apis",
        path: "{{stack:targetPath}}/packages/config-typescript/base.json",
        modules,
      },
    ],
  };

  return {
    module,
    dependency: {
      _tag: "required-module" as const,
      target: { kind: "workspace", name: "root" },
      moduleId: id,
    },
  };
};
