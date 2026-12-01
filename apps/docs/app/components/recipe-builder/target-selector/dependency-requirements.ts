import type { Blueprint } from "@repo/domain/Blueprint";
import { bindModuleDependencyTarget } from "@repo/domain/Catalog";
import type { DependencyBinding } from "@repo/domain/Selection";
import type { RecipeBuilderCatalog } from "../../../workers/recipe-builder/domain";
import { resolvedOwnerKey } from "../form";

export const foreignRequirements = (
  blueprint: Blueprint | undefined,
  catalog: RecipeBuilderCatalog | undefined,
  bindings: ReadonlyArray<DependencyBinding> | undefined,
) => {
  const byTarget = new Map<
    string,
    { modules: Set<string>; capabilities: Set<string> }
  >();
  if (!blueprint || !catalog) return byTarget;
  const keyFor = (identity: { kind: string; name: string }) =>
    resolvedOwnerKey(
      identity,
      catalog.targets.find(({ kind }) => kind === identity.kind)?.defaultName,
    );
  const nodes = new Map<string, Blueprint["nodes"][number]>(
    blueprint.nodes.map((node) => [node.id, node]),
  );
  const catalogOwners = new Map(
    catalog.targetModules.map((entry) => [keyFor(entry.owner), entry.modules]),
  );

  for (const edge of blueprint.edges) {
    if (edge.reason !== "required-module") continue;
    const from = nodes.get(edge.from);
    const to = nodes.get(edge.to);
    if (
      from?._tag !== "attached-module" ||
      to?._tag !== "attached-module" ||
      from.targetId === to.targetId
    )
      continue;
    const source = nodes.get(from.targetId);
    if (source?._tag !== "target") continue;
    const module = catalogOwners
      .get(from.targetId)
      ?.find(({ id }) => id === from.moduleId);
    const destination = catalogOwners
      .get(to.targetId)
      ?.find(({ id }) => id === to.moduleId);
    if (!module) continue;
    for (const dependency of module.dependencies) {
      if (dependency._tag === "required-target") continue;
      const fallback = bindModuleDependencyTarget(
        source.identity,
        dependency.target,
      );
      const binding = bindings?.find(
        ({ owner, moduleId, role, target }) =>
          keyFor(owner) === from.targetId &&
          moduleId === from.moduleId &&
          role === dependency.role &&
          target.kind === fallback.kind,
      );
      if (keyFor(binding?.target ?? fallback) !== to.targetId) continue;
      const requirements = byTarget.get(to.targetId) ?? {
        modules: new Set<string>(),
        capabilities: new Set<string>(),
      };
      if (
        dependency._tag === "required-module" &&
        dependency.moduleId === to.moduleId
      )
        requirements.modules.add(to.moduleId);
      if (
        dependency._tag === "required-capability" &&
        destination?.provides?.includes(dependency.capability)
      )
        requirements.capabilities.add(dependency.capability);
      byTarget.set(to.targetId, requirements);
    }
  }
  return byTarget;
};
