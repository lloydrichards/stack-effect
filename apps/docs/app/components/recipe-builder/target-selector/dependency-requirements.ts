import {
  type Blueprint,
  BlueprintNode,
  toAttachedModuleNodeId,
} from "@repo/domain/Blueprint";
import {
  bindModuleDependencyTarget,
  ModuleDependency,
  ModuleId,
  type TargetIdentity,
  TargetKey,
} from "@repo/domain/Catalog";
import type { DependencyBinding } from "@repo/domain/Selection";
import type { RecipeBuilderCatalog } from "../../../workers/recipe-builder/domain";
import { resolvedOwnerKey, type TargetInstance } from "../form";
import { modulesForTarget } from "../module-choices";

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

const reachableModules = (
  blueprint: Blueprint,
  targets: ReadonlyArray<TargetInstance>,
  catalog: RecipeBuilderCatalog,
  keyFor: (target: Pick<TargetInstance, "kind" | "name">) => string,
) => {
  const definitions = new Map<string, RecipeBuilderCatalog["targets"][number]>(
    catalog.targets.map((target) => [target.kind, target]),
  );

  const modules = new Set<string>(
    targets.flatMap((target) =>
      [
        ...target.modules,
        ...(definitions.get(target.kind)?.requiredModules ?? []),
      ].map((id) =>
        toAttachedModuleNodeId(
          TargetKey.make(keyFor(target)),
          ModuleId.make(id),
        ),
      ),
    ),
  );

  for (const node of blueprint.nodes) {
    if (
      BlueprintNode.guards["attached-module"](node) &&
      node.targetId === "workspace/"
    )
      modules.add(node.id);
  }

  const dependencies = Map.groupBy(
    blueprint.edges.filter(({ reason }) => reason === "required-module"),
    ({ from }): string => from,
  );

  for (const id of modules) {
    for (const edge of dependencies.get(id) ?? []) modules.add(edge.to);
  }

  return modules;
};

export const bindingsAfterModuleEdit = (
  bindings: ReadonlyArray<DependencyBinding>,
  previous: ReadonlyArray<TargetInstance>,
  updated: ReadonlyArray<TargetInstance>,
  context: {
    blueprint: Blueprint | undefined;
    catalog: RecipeBuilderCatalog;
    keyFor: (target: Pick<TargetInstance, "kind" | "name">) => string;
  },
) => {
  const { blueprint, catalog, keyFor } = context;

  const before =
    blueprint && reachableModules(blueprint, previous, catalog, keyFor);

  const after =
    blueprint && reachableModules(blueprint, updated, catalog, keyFor);

  return bindings.filter(({ owner, moduleId }) => {
    const key = keyFor(owner);
    const id = toAttachedModuleNodeId(TargetKey.make(key), moduleId);

    if (before?.has(id)) return after?.has(id) === true;

    const selectedBefore = previous.find(
      (target) => keyFor(target) === key,
    )?.modules;

    const selectedAfter = updated.find(
      (target) => keyFor(target) === key,
    )?.modules;

    return (
      !selectedBefore?.includes(moduleId) || selectedAfter?.includes(moduleId)
    );
  });
};

export const fallbackBindingsTo = (
  blueprint: Blueprint,
  catalog: RecipeBuilderCatalog,
  targetKey: string,
  target: TargetIdentity,
): ReadonlyArray<DependencyBinding> => {
  const nodes = new Map(blueprint.nodes.map((node) => [node.id, node]));

  return blueprint.edges.flatMap((edge) => {
    if (
      edge.to !== targetKey ||
      edge.reason !== "required-target" ||
      !edge.role
    )
      return [];

    const source = nodes.get(edge.from);

    if (!BlueprintNode.guards["attached-module"](source)) return [];

    const owner = nodes.get(source.targetId);

    if (!BlueprintNode.guards.target(owner)) return [];

    const definition = modulesForTarget(catalog, owner.identity).find(
      ({ id }) => id === source.moduleId,
    );

    const dependency = definition?.dependencies.find(
      ({ role }) => role === edge.role,
    );

    if (
      !dependency ||
      (ModuleDependency.guards["required-target"](dependency) &&
        dependency.fromModule)
    )
      return [];

    const moduleId = ModuleDependency.guards["required-module"](dependency)
      ? (dependency.bindingModule ?? source.moduleId)
      : source.moduleId;

    return [{ owner: owner.identity, moduleId, role: edge.role, target }];
  });
};
