import { ModuleDependency, TargetIdentity } from "@repo/domain/Catalog";
import { Option, Schema } from "effect";
import type {
  CatalogModule,
  RecipeBuilderCatalog,
} from "../../workers/recipe-builder/domain";
import type { TargetInstance } from "./form";

const keyOf = ({ kind, name }: Pick<TargetInstance, "kind" | "name">) =>
  `${kind}/${name}`;

export const modulesForTarget = (
  catalog: RecipeBuilderCatalog | undefined,
  target: Pick<TargetInstance, "kind" | "name">,
) =>
  catalog?.targetModules.find(({ owner }) =>
    target.kind === "workspace"
      ? owner.kind === target.kind
      : keyOf(owner) === keyOf(target),
  )?.modules ?? [];

const localRequirements = (
  module: CatalogModule,
  target: Pick<TargetInstance, "kind" | "name">,
  defaultName: string | undefined,
) =>
  module.dependencies.filter((dependency) => {
    if (
      ModuleDependency.guards["required-target"](dependency) ||
      dependency.role !== undefined
    )
      return false;
    const reference = dependency.target;

    return (
      reference === "self" ||
      (reference.kind === target.kind &&
        (reference.name || defaultName) === (target.name || defaultName))
    );
  });

export const moduleChoiceGroups = (
  catalog: RecipeBuilderCatalog | undefined,
  target: TargetInstance,
  owner: Pick<TargetInstance, "kind" | "name"> = target,
  excludedIds: ReadonlySet<string> = new Set(),
) => {
  const definition = catalog?.targets.find(({ kind }) => kind === target.kind);
  const modules = modulesForTarget(catalog, owner);

  const byId = new Map<string, CatalogModule>(
    modules.map((module) => [module.id, module]),
  );

  const attached = new Set([
    ...(definition?.requiredModules ?? []),
    ...target.modules,
  ]);

  const requiredCapabilities = new Set<string>();

  for (const id of attached) {
    const module = byId.get(id);

    if (!module) continue;

    for (const dependency of localRequirements(
      module,
      owner,
      definition?.defaultName,
    )) {
      if (ModuleDependency.guards["required-module"](dependency))
        attached.add(dependency.moduleId);

      if (ModuleDependency.guards["required-capability"](dependency))
        requiredCapabilities.add(dependency.capability);
    }
  }

  const providers = new Map<string, CatalogModule[]>();

  for (const module of modules) {
    for (const capability of module.provides ?? []) {
      const options = providers.get(capability) ?? [];
      options.push(module);
      providers.set(capability, options);
    }
  }

  return [...providers].flatMap(([capability, options]) => {
    const required = requiredCapabilities.has(capability);

    const choices = options.filter(
      ({ id, visibility }) => visibility === "public" && !excludedIds.has(id),
    );

    if (choices.length === 0 || (!required && choices.length < 2)) return [];
    const selected = options.find(({ id }) => attached.has(id));

    return [{ capability, required, selected, choices }];
  });
};

export const needsModuleChoice = (
  catalog: RecipeBuilderCatalog | undefined,
  target: TargetInstance,
) =>
  moduleChoiceGroups(catalog, target).some(
    ({ required, selected }) => required && selected === undefined,
  );

export const sharesCapability = (left: CatalogModule, right: CatalogModule) =>
  left.id !== right.id &&
  left.provides?.some((capability) => right.provides?.includes(capability)) ===
    true;

export const modulesConflict = (left: CatalogModule, right: CatalogModule) =>
  left.id !== right.id &&
  (left.conflictsWith?.includes(right.id) ||
    right.conflictsWith?.includes(left.id) ||
    sharesCapability(left, right));

export const modulesDependingOn = (
  modules: ReadonlyArray<CatalogModule>,
  removed: ReadonlySet<string>,
  target: Pick<TargetInstance, "kind" | "name">,
  defaultName: string | undefined,
) => {
  const unavailable = new Set(removed);
  let previousSize: number;

  do {
    previousSize = unavailable.size;

    for (const module of modules) {
      if (
        localRequirements(module, target, defaultName).some(
          (dependency) =>
            ModuleDependency.guards["required-module"](dependency) &&
            unavailable.has(dependency.moduleId),
        )
      )
        unavailable.add(module.id);
    }
  } while (unavailable.size !== previousSize);

  return unavailable;
};

type Owner = Pick<TargetInstance, "kind" | "name">;

export const projectDatabaseOptions = (
  catalog: RecipeBuilderCatalog | undefined,
  owner: Owner,
) => {
  const defaultName = catalog?.targets.find(
    ({ kind }) => kind === owner.kind,
  )?.defaultName;

  const identity = Schema.decodeOption(TargetIdentity)(owner);

  return Option.isSome(identity)
    ? (catalog?.configuration.databases ?? []).filter(({ target }) =>
        target.matchesReference(identity.value, defaultName),
      )
    : [];
};

export const needsDatabaseProvider = (
  catalog: RecipeBuilderCatalog | undefined,
  target: TargetInstance,
) => {
  return (
    target.requestedDatabaseCapability !== undefined &&
    !projectDatabaseOptions(catalog, target).some(
      ({ capability, moduleId }) =>
        capability === target.requestedDatabaseCapability &&
        target.modules.includes(moduleId),
    )
  );
};
