import {
  bindModuleDependencyTarget,
  ModuleDependency,
  TargetIdentity,
  targetPathsOverlap,
} from "@repo/domain/Catalog";
import { Option, Schema } from "effect";
import type {
  CatalogModule,
  RecipeBuilderCatalog,
} from "../../../workers/recipe-builder/domain";
import {
  ownerKey,
  resolvedOwnerKey,
  type SupportConfiguration,
  type SupportSelection,
  type TargetInstance,
  type TargetModuleRequirement,
} from "../form";

type Owner = SupportConfiguration["owner"];

const moduleKey = (owner: Owner, moduleId: string) =>
  `${ownerKey(owner)}#${moduleId}`;

export const moduleRequiresCapability = (
  root: CatalogModule,
  rootOwner: Owner,
  provider: { capability: string; target: Owner },
  catalog: RecipeBuilderCatalog | undefined,
): boolean => {
  if (catalog === undefined) return false;

  const keyFor = (target: Owner) =>
    resolvedOwnerKey(
      target,
      catalog.targets.find(({ kind }) => kind === target.kind)?.defaultName,
    );

  const modulesByOwner = new Map(
    catalog.targetModules.map(({ owner, modules }) => [
      ownerKey(owner),
      new Map(modules.map((module) => [module.id, module])),
    ]),
  );

  const visited = new Set<string>();

  const visit = (module: CatalogModule, owner: Owner): boolean => {
    const key = moduleKey(owner, module.id);

    if (visited.has(key)) return false;
    visited.add(key);

    if (
      module.dependencies.some(
        (dependency) =>
          ModuleDependency.guards["required-capability"](dependency) &&
          dependency.capability === provider.capability &&
          keyFor(bindModuleDependencyTarget(owner, dependency.target)) ===
            keyFor(provider.target),
      )
    ) {
      return true;
    }

    const requiredModules = module.dependencies.flatMap((dependency) => {
      if (!ModuleDependency.guards["required-module"](dependency)) return [];
      const destination = bindModuleDependencyTarget(owner, dependency.target);

      return [
        {
          owner: destination,
          module: modulesByOwner
            .get(ownerKey(destination))
            ?.get(dependency.moduleId),
        },
      ];
    });

    const impliedModules = module.implies.flatMap((implication) => {
      const entry = catalog.targetModules.find(
        ({ owner: candidate, modules }) =>
          candidate.kind === implication.targetKind &&
          modules.some(({ id }) => id === implication.moduleId),
      );

      return entry
        ? [
            {
              owner: entry.owner,
              module: entry.modules.find(
                ({ id }) => id === implication.moduleId,
              ),
            },
          ]
        : [];
    });

    const requiredChildren = module.children.flatMap((child) =>
      child.requirement === "required"
        ? [
            {
              owner,
              module: modulesByOwner.get(ownerKey(owner))?.get(child.moduleId),
            },
          ]
        : [],
    );

    return [...requiredModules, ...impliedModules, ...requiredChildren].some(
      (candidate) =>
        candidate.module !== undefined &&
        visit(candidate.module, candidate.owner),
    );
  };

  return visit(root, rootOwner);
};

export type ModuleRelationshipNode = {
  readonly owner: Owner;
  readonly module: CatalogModule;
  readonly requirement: "required" | "optional";
  readonly children: ReadonlyArray<ModuleRelationshipNode>;
  readonly configuration?: SupportConfiguration;
};

const descendantIds = (
  module: CatalogModule,
  modules: ReadonlyArray<CatalogModule>,
): ReadonlySet<string> => {
  const modulesById = new Map<string, CatalogModule>(
    modules.map((candidate) => [candidate.id, candidate]),
  );

  const descendants = new Set<string>();

  const visit = (moduleId: string) => {
    if (descendants.has(moduleId)) return;
    descendants.add(moduleId);
    modulesById
      .get(moduleId)
      ?.children.forEach((child) => visit(child.moduleId));
  };

  module.children.forEach((child) => visit(child.moduleId));

  return descendants;
};

export const buildModuleRelationshipNodes = (
  root: CatalogModule,
  rootOwner: Owner,
  catalog: Pick<RecipeBuilderCatalog, "targets" | "targetModules"> | undefined,
): ReadonlyArray<ModuleRelationshipNode> => {
  if (catalog === undefined) return [];
  const visited = new Set([moduleKey(rootOwner, root.id)]);

  const modulesByOwner = new Map(
    catalog.targetModules.map(({ owner, modules }) => [
      ownerKey(owner),
      {
        modules,
        modulesById: new Map<string, CatalogModule>(
          modules.map((module) => [module.id, module]),
        ),
      },
    ]),
  );

  const resolve = (owner: Owner, moduleId: string) =>
    modulesByOwner.get(ownerKey(owner))?.modulesById.get(moduleId);

  const childrenFor = (
    module: CatalogModule,
    owner: Owner,
    includeModuleChildren = true,
  ): ReadonlyArray<ModuleRelationshipNode> => {
    const configuration = module.children.length
      ? { owner, parentId: module.id }
      : undefined;

    const candidates = [
      ...module.dependencies.flatMap((dependency) =>
        ModuleDependency.guards["required-module"](dependency)
          ? [
              {
                owner: bindModuleDependencyTarget(owner, dependency.target),
                moduleId: dependency.moduleId,
                requirement: "required" as const,
              },
            ]
          : [],
      ),
      ...module.implies.flatMap((implication) => {
        const target = catalog.targets.find(
          (candidate) => candidate.kind === implication.targetKind,
        );

        return target
          ? [
              {
                owner: {
                  kind: target.kind,
                  name: target.defaultName ?? target.kind,
                },
                moduleId: implication.moduleId,
                requirement: "required" as const,
              },
            ]
          : [];
      }),
      ...(includeModuleChildren
        ? module.children.map((child) => ({
            owner,
            moduleId: child.moduleId,
            requirement: child.requirement,
            // oxlint-disable-next-line anti-slop/no-conditional-empty-object-spread -- Only optional children carry their parent's configuration.
            ...(child.requirement === "optional" && configuration
              ? { configuration }
              : {}),
          }))
        : []),
    ];

    return candidates.flatMap((candidate) => {
      const key = moduleKey(candidate.owner, candidate.moduleId);

      if (visited.has(key)) return [];
      const child = resolve(candidate.owner, candidate.moduleId);

      if (child === undefined) return [];
      visited.add(key);

      return [
        {
          owner: candidate.owner,
          module: child,
          requirement: candidate.requirement,
          children: childrenFor(child, candidate.owner),
          // oxlint-disable-next-line anti-slop/no-conditional-empty-object-spread -- Keep configuration absent on candidates that have no configuration controls.
          ...("configuration" in candidate
            ? { configuration: candidate.configuration }
            : {}),
        },
      ];
    });
  };

  return childrenFor(root, rootOwner, false);
};

type TargetNameDefinition = Pick<
  RecipeBuilderCatalog["targets"][number],
  "kind" | "defaultName" | "placement"
>;

const decodeTargetIdentity = Schema.decodeUnknownOption(TargetIdentity);

const targetLocation = (
  identity: TargetIdentity,
  definition: TargetNameDefinition | undefined,
) => ({
  packageName: identity
    .withDefaultName(definition?.defaultName)
    .toPackageName(),
  path: identity.toPath(definition?.defaultName, definition?.placement),
});

const targetLocations = (
  targets: ReadonlyArray<Pick<TargetInstance, "kind" | "name">>,
  definitions: ReadonlyArray<TargetNameDefinition>,
) =>
  targets.flatMap((target) => {
    if (target.kind === "workspace") return [];

    const decoded = decodeTargetIdentity(target);

    if (Option.isNone(decoded)) return [];

    const identity = decoded.value;

    return [
      targetLocation(
        identity,
        definitions.find(({ kind }) => kind === identity.kind),
      ),
    ];
  });

const conflictingLocation = (
  candidate: ReturnType<typeof targetLocation>,
  owners: ReturnType<typeof targetLocations>,
) =>
  owners.find(
    ({ packageName, path }) =>
      packageName === candidate.packageName ||
      targetPathsOverlap(path, candidate.path),
  );

export const conflictingTargetLocation = (
  identity: TargetIdentity,
  definition: TargetNameDefinition,
  targets: ReadonlyArray<Pick<TargetInstance, "kind" | "name">>,
  definitions: ReadonlyArray<TargetNameDefinition>,
) =>
  conflictingLocation(
    targetLocation(identity, definition),
    targetLocations(targets, definitions),
  );

export const nextTargetName = (
  definition: TargetNameDefinition,
  targets: ReadonlyArray<Pick<TargetInstance, "kind" | "name">>,
  definitions: ReadonlyArray<TargetNameDefinition>,
): string => {
  const { kind, defaultName, placement } = definition;

  const canonicalName = (name: string) =>
    new TargetIdentity({ kind, name }).withDefaultName().name;

  const catalogName = (defaultName ?? kind).trim();
  const baseName = catalogName ? canonicalName(catalogName) : "";
  const owners = targetLocations(targets, definitions);

  const available = (identity: TargetIdentity) =>
    conflictingLocation(targetLocation(identity, definition), owners) ===
    undefined;

  if (
    kind !== "package" &&
    defaultName !== undefined &&
    !targets.some((target) => target.kind === kind) &&
    available(new TargetIdentity({ kind, name: "" }))
  )
    return "";

  const availableName = (name: string) =>
    available(new TargetIdentity({ kind, name }));

  if (baseName && availableName(baseName)) return baseName;

  // A conflicting parent directory can block all suffixes of a nested name.
  const defaultFolder =
    placement?.defaultDirectory ??
    (kind === "package"
      ? baseName
      : new TargetIdentity({ kind, name: "" })
          .toPath(defaultName, placement)
          .split("/")
          .slice(1)
          .join("/"));

  const suffixBase = canonicalName(
    defaultFolder.trim() || baseName || kind,
  ).replaceAll("/", "-");

  const withSuffix = (suffix: number) => `${suffixBase}-${suffix}`;
  let suffix = 2;

  while (!availableName(withSuffix(suffix))) suffix += 1;

  return withSuffix(suffix);
};

const addModuleImplications = (
  updatedTargets: Array<TargetInstance>,
  sourceTargetId: string,
  sourceModule: CatalogModule,
  catalog: RecipeBuilderCatalog,
  nextId: () => number,
): void => {
  for (const implication of sourceModule.implies) {
    const definition = catalog.targets.find(
      (candidate) => candidate.kind === implication.targetKind,
    );

    if (definition === undefined) continue;

    const matchingTargets = updatedTargets.filter(
      (target) => target.kind === definition.kind,
    );

    if (matchingTargets.length > 1) continue;
    const existingTarget = matchingTargets[0];

    const moduleAlreadySelected =
      existingTarget?.modules.includes(implication.moduleId) ?? false;

    const moduleWasDependencyAdded =
      existingTarget?.requirements?.some(
        (candidate) =>
          candidate.moduleId === implication.moduleId && candidate.addedModule,
      ) ?? false;

    const requirement: TargetModuleRequirement = {
      sourceTargetId,
      sourceModuleId: sourceModule.id,
      moduleId: implication.moduleId,
      addedModule: moduleWasDependencyAdded || !moduleAlreadySelected,
    };

    if (existingTarget) {
      updatedTargets.forEach((target, index) => {
        if (target.id !== existingTarget.id) return;
        updatedTargets[index] = {
          ...target,
          modules: Array.from(
            new Set([...target.modules, implication.moduleId]),
          ),
          requirements: [...(target.requirements ?? []), requirement],
        };
      });
      continue;
    }

    updatedTargets.push({
      id: `implied-${definition.kind}-${nextId()}`,
      kind: definition.kind,
      name: nextTargetName(definition, updatedTargets, catalog.targets),
      modules: [implication.moduleId],
      requirements: [requirement],
      addedByDependency: true,
    });
  }
};

const removeModuleImplications = (
  targets: ReadonlyArray<TargetInstance>,
  sourceTargetId: string,
  sourceModuleId: string,
): ReadonlyArray<TargetInstance> => {
  return targets.flatMap((target) => {
    const comesFromSource = (requirement: TargetModuleRequirement) =>
      requirement.sourceTargetId === sourceTargetId &&
      requirement.sourceModuleId === sourceModuleId;

    const removed = (target.requirements ?? []).filter(comesFromSource);

    if (removed.length === 0) return [target];

    const requirements = (target.requirements ?? []).filter(
      (requirement) => !comesFromSource(requirement),
    );

    const removableModules = new Set(
      removed
        .filter(
          (requirement) =>
            requirement.addedModule &&
            !requirements.some(
              (remaining) => remaining.moduleId === requirement.moduleId,
            ),
        )
        .map((requirement) => requirement.moduleId),
    );

    const modules = target.modules.filter(
      (moduleId) => !removableModules.has(moduleId),
    );

    if (target.addedByDependency && modules.length === 0) return [];

    return requirements.length === 0
      ? [{ ...target, modules, requirements, addedByDependency: undefined }]
      : [{ ...target, modules, requirements }];
  });
};

export const removeTargetAndDependencies = (
  targets: ReadonlyArray<TargetInstance>,
  id: string,
): ReadonlyArray<TargetInstance> => {
  const removed = targets.find((target) => target.id === id);

  const afterDownstreamCleanup = (removed?.modules ?? []).reduce(
    (current, moduleId) => removeModuleImplications(current, id, moduleId),
    targets,
  );

  const afterUpstreamCleanup = (removed?.requirements ?? []).reduce(
    (current, requirement) =>
      removeModuleImplications(
        current.map((target) =>
          target.id === requirement.sourceTargetId
            ? {
                ...target,
                modules: target.modules.filter(
                  (moduleId) => moduleId !== requirement.sourceModuleId,
                ),
              }
            : target,
        ),
        requirement.sourceTargetId,
        requirement.sourceModuleId,
      ),
    afterDownstreamCleanup,
  );

  return afterUpstreamCleanup.filter((target) => target.id !== id);
};

export const removeModuleSupportSelections = (
  selections: ReadonlyArray<SupportSelection>,
  target: Pick<TargetInstance, "kind" | "name">,
  module: CatalogModule,
  modules: ReadonlyArray<CatalogModule>,
): ReadonlyArray<SupportSelection> => {
  const targetOwnerKey = ownerKey(target);

  const removedParentIds = new Set([
    module.id,
    ...descendantIds(module, modules),
  ]);

  return selections.filter(
    (selection) =>
      ownerKey(selection.owner) !== targetOwnerKey ||
      !removedParentIds.has(selection.parentId),
  );
};

export const removeTargetSupportSelections = (
  selections: ReadonlyArray<SupportSelection>,
  removedTargets: ReadonlyArray<Pick<TargetInstance, "kind" | "name">>,
): ReadonlyArray<SupportSelection> => {
  const removedOwners = new Set(removedTargets.map(ownerKey));

  return selections.filter(
    (selection) => !removedOwners.has(ownerKey(selection.owner)),
  );
};

type SupportSelectionReconciliation = {
  readonly selections: ReadonlyArray<SupportSelection>;
  readonly removedModules: ReadonlyArray<string>;
};

/**
 * Keep the support selections the current catalog still resolves. Removing a
 * catalog source can drop a support target or module that a selection names.
 */
export const retainCatalogSupportSelections = (
  selections: ReadonlyArray<SupportSelection>,
  catalog: Pick<RecipeBuilderCatalog, "targetModules">,
): SupportSelectionReconciliation => {
  const modulesByOwner = new Map(
    catalog.targetModules.map(({ owner, modules }) => [
      ownerKey(owner),
      new Set<string>(modules.map((module) => module.id)),
    ]),
  );

  const reconciled = selections.map((selection) => {
    const supported = modulesByOwner.get(ownerKey(selection.owner));

    const kept =
      supported?.has(selection.parentId) === true
        ? selection.selected.filter((id) => supported.has(id))
        : undefined;

    return {
      selection:
        kept === undefined
          ? undefined
          : kept.length === selection.selected.length
            ? selection
            : { ...selection, selected: kept },
      removed: selection.selected.filter((id) => !kept?.includes(id)),
    };
  });

  const retained = reconciled.flatMap(({ selection }) =>
    selection === undefined ? [] : [selection],
  );

  return {
    selections:
      retained.length === selections.length &&
      retained.every((selection, index) => selection === selections[index])
        ? selections
        : retained,
    removedModules: reconciled.flatMap(({ removed }) => removed),
  };
};

export const publicRootModules = <
  T extends Pick<CatalogModule, "id" | "visibility" | "children">,
>(
  modules: ReadonlyArray<T>,
) => {
  const childIds = new Set(
    modules.flatMap((module) => module.children.map((child) => child.moduleId)),
  );

  return modules.filter(
    (module) => module.visibility === "public" && !childIds.has(module.id),
  );
};

export const toggleTargetModule = (
  targets: ReadonlyArray<TargetInstance>,
  target: TargetInstance,
  module: CatalogModule,
  modules: ReadonlyArray<CatalogModule>,
  catalog: RecipeBuilderCatalog,
  nextId: () => number,
): ReadonlyArray<TargetInstance> => {
  const selected = target.modules.includes(module.id);

  if (!selected) {
    const updated = targets.map((candidate) =>
      candidate.id === target.id
        ? { ...candidate, modules: [...candidate.modules, module.id] }
        : candidate,
    );

    addModuleImplications(updated, target.id, module, catalog, nextId);

    return updated;
  }

  const descendants = descendantIds(module, modules);

  const updated = targets.map((candidate) =>
    candidate.id === target.id
      ? {
          ...candidate,
          modules: candidate.modules.filter(
            (moduleId) => moduleId !== module.id && !descendants.has(moduleId),
          ),
        }
      : candidate,
  );

  return removeModuleImplications(updated, target.id, module.id);
};

export const toggleSupportSelection = (
  selections: ReadonlyArray<SupportSelection>,
  configuration: SupportConfiguration,
  moduleId: string,
): ReadonlyArray<SupportSelection> => {
  const key = supportConfigurationKey(configuration);

  const existing = selections.find(
    (selection) => supportConfigurationKey(selection) === key,
  );

  const selected = existing?.selected ?? [];

  const nextSelected = selected.includes(moduleId)
    ? selected.filter((selectedId) => selectedId !== moduleId)
    : [...selected, moduleId];

  return [
    ...selections.filter(
      (selection) => supportConfigurationKey(selection) !== key,
    ),
    { ...configuration, selected: nextSelected },
  ];
};

export const dependencySourceNames = (
  target: TargetInstance,
  targets: ReadonlyArray<TargetInstance>,
): ReadonlyArray<string> => {
  return Array.from(
    new Set(
      (target.requirements ?? []).flatMap((requirement) => {
        const source = targets.find(
          (candidate) => candidate.id === requirement.sourceTargetId,
        );

        return source ? [`${source.kind}/${source.name}`] : [];
      }),
    ),
  );
};

export const supportConfigurationKey = (
  configuration: SupportConfiguration,
): string => {
  return `${ownerKey(configuration.owner)}#${configuration.parentId}`;
};
