import { type Blueprint, BlueprintNode } from "@repo/domain/Blueprint";
import {
  bindModuleDependencyTarget,
  ModuleDependency,
} from "@repo/domain/Catalog";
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
      !BlueprintNode.guards["attached-module"](from) ||
      !BlueprintNode.guards["attached-module"](to) ||
      from.targetId === to.targetId
    )
      continue;
    const source = nodes.get(from.targetId);

    if (!BlueprintNode.guards.target(source)) continue;

    const module = catalogOwners
      .get(from.targetId)
      ?.find(({ id }) => id === from.moduleId);

    const destination = catalogOwners
      .get(to.targetId)
      ?.find(({ id }) => id === to.moduleId);

    if (!module) continue;

    for (const dependency of module.dependencies) {
      if (ModuleDependency.guards["required-target"](dependency)) continue;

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
        ModuleDependency.guards["required-module"](dependency) &&
        dependency.moduleId === to.moduleId
      )
        requirements.modules.add(to.moduleId);

      if (
        ModuleDependency.guards["required-capability"](dependency) &&
        destination?.provides?.includes(dependency.capability)
      )
        requirements.capabilities.add(dependency.capability);
      byTarget.set(to.targetId, requirements);
    }
  }

  return byTarget;
};
