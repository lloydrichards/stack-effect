import {
  ModuleDependency,
  ModuleId,
  TargetIdentity,
  TargetKind,
} from "@repo/domain/Catalog";
import type { DependencyBinding } from "@repo/domain/Selection";
import { Option, Schema } from "effect";
import type { RecipeBuilderCatalog } from "../../workers/recipe-builder/domain";
import type { RecipeBuilderFormValues, TargetInstance } from "./form";
import { needsModuleChoice } from "./module-choices";

const connectionId = ModuleId.make("mcp-ui-connect");
const viewId = ModuleId.make("server-mcp-app-view");

type Owner = Pick<TargetInstance, "kind" | "name">;

type ServerSelection = Pick<RecipeBuilderFormValues, "targets" | "bindings">;

type BindingRole = Pick<DependencyBinding, "owner" | "moduleId" | "role">;

const identityFor = ({ kind, name }: Owner) =>
  new TargetIdentity({ kind: TargetKind.make(kind), name });

const decodeIdentity = Schema.decodeUnknownOption(TargetIdentity);

const identityKey = (catalog: RecipeBuilderCatalog, target: Owner) => {
  const identity = decodeIdentity(target);

  return Option.isSome(identity)
    ? identity.value
        .withDefaultName(
          catalog.targets.find(({ kind }) => kind === target.kind)?.defaultName,
        )
        .toKey()
    : `${target.kind}/${target.name}`;
};

export const sameBindingRole = (
  left: BindingRole,
  right: BindingRole,
  keyFor: (owner: TargetIdentity) => string,
) =>
  left.moduleId === right.moduleId &&
  left.role === right.role &&
  keyFor(left.owner) === keyFor(right.owner);

const modulesOn = (catalog: RecipeBuilderCatalog, target: Owner) => {
  const ownerKey = identityKey(catalog, target);

  return (
    catalog.targetModules.find(
      ({ owner }) => identityKey(catalog, owner) === ownerKey,
    )?.modules ?? []
  );
};

// The owner may not have been projected yet while it is in the Add target picker.
export const declaresMcpUiConnection = (
  catalog: RecipeBuilderCatalog | undefined,
  kind: string,
) =>
  catalog?.targets
    .find((target) => target.kind === kind)
    ?.requiredModules.includes(connectionId) ?? false;

export const mcpUiRelationship = (
  catalog: RecipeBuilderCatalog | undefined,
  target: Owner,
) => {
  if (!catalog || !declaresMcpUiConnection(catalog, target.kind))
    return undefined;

  const connection = modulesOn(catalog, target).find(
    ({ id }) => id === connectionId,
  );

  const dependency = connection?.dependencies.find(
    (item) =>
      ModuleDependency.guards["required-module"](item) &&
      item.moduleId === viewId &&
      item.target !== "self" &&
      item.role === "server",
  );

  if (
    !ModuleDependency.guards["required-module"](dependency) ||
    dependency.target === "self"
  )
    return undefined;

  const view = modulesOn(catalog, dependency.target).find(
    ({ id }) => id === viewId,
  );

  const reverse = view?.dependencies.find(
    (item) =>
      ModuleDependency.guards["required-target"](item) &&
      item.identity.kind === target.kind &&
      item.role === "view",
  );

  if (!ModuleDependency.guards["required-target"](reverse)) return undefined;

  return {
    fallback: dependency.target,
    forwardRole: "server",
    reverseRole: "view",
    // A server that accepts many connected UIs is shared instead of claimed.
    shared: reverse.cardinality === "many",
  } as const;
};

type Relationship = NonNullable<ReturnType<typeof mcpUiRelationship>>;

const selectedModuleIds = (
  catalog: RecipeBuilderCatalog,
  target: TargetInstance,
) => {
  const modules = modulesOn(catalog, target);

  const selected = new Set<string>([
    ...(catalog.targets.find(({ kind }) => kind === target.kind)
      ?.requiredModules ?? []),
    ...target.modules,
  ]);

  for (const id of selected)
    for (const dependency of modules.find((module) => module.id === id)
      ?.dependencies ?? [])
      if (
        ModuleDependency.guards["required-module"](dependency) &&
        dependency.target === "self"
      )
        selected.add(dependency.moduleId);

  return selected;
};

// A server role that takes one target is claimed by each UI whose modules fill it.
const singleRoleClaims = (
  catalog: RecipeBuilderCatalog,
  target: TargetInstance,
  server: TargetIdentity,
) => {
  const selected = selectedModuleIds(catalog, target);

  return modulesOn(catalog, server).flatMap(({ id, dependencies }) =>
    dependencies.flatMap((dependency) =>
      ModuleDependency.guards["required-target"](dependency) &&
      dependency.identity.kind === target.kind &&
      dependency.cardinality !== "many" &&
      (dependency.fromModule === undefined ||
        selected.has(dependency.fromModule))
        ? [`${id}/${dependency.role}`]
        : [],
    ),
  );
};

const forwardRole = (
  target: Owner,
  relationship: Relationship,
): BindingRole => ({
  owner: identityFor(target),
  moduleId: connectionId,
  role: relationship.forwardRole,
});

export const bindMcpUiServer = (
  catalog: RecipeBuilderCatalog | undefined,
  target: TargetInstance,
  server: TargetIdentity,
): DependencyBinding | undefined => {
  const relationship = mcpUiRelationship(catalog, target);

  return (
    relationship && { ...forwardRole(target, relationship), target: server }
  );
};

const assignMcpServers = (
  catalog: RecipeBuilderCatalog,
  selection: ServerSelection,
) => {
  const keyFor = (target: Owner) => identityKey(catalog, target);
  const bindings = selection.bindings ?? [];

  const views = selection.targets.flatMap((target) => {
    const relationship = mcpUiRelationship(catalog, target);

    if (!relationship) return [];

    const forward = bindings.find(
      (binding) =>
        sameBindingRole(binding, forwardRole(target, relationship), keyFor) &&
        binding.target.kind === relationship.fallback.kind,
    );

    const reverse = bindings.find(
      (binding) =>
        binding.moduleId === viewId &&
        binding.role === relationship.reverseRole &&
        binding.owner.kind === relationship.fallback.kind &&
        keyFor(binding.target) === keyFor(target),
    );

    const claims = singleRoleClaims(catalog, target, relationship.fallback);

    return [
      {
        target,
        relationship,
        claims,
        server: forward?.target ?? reverse?.owner,
      },
    ];
  });

  views.sort((left, right) =>
    keyFor(left.target).localeCompare(keyFor(right.target)),
  );
  const claimed = new Set<string>();

  for (const view of views) {
    const { server } = view;

    if (!server) continue;
    const slots = view.claims.map((claim) => `${keyFor(server)} ${claim}`);

    // A saved server whose single role another UI already fills is chosen again.
    if (slots.some((slot) => claimed.has(slot))) view.server = undefined;
    else for (const slot of slots) claimed.add(slot);
  }

  const explicit = new Set(selection.targets.map(keyFor));

  return views.map(({ target, relationship, claims, server }) => {
    const { fallback } = relationship;

    const occupied = (candidate: Owner) =>
      claims.some((claim) => claimed.has(`${keyFor(candidate)} ${claim}`));

    const choices = selection.targets
      .filter(
        (candidate) =>
          candidate.kind === fallback.kind &&
          !occupied(candidate) &&
          modulesOn(catalog, candidate).some(({ id }) => id === viewId),
      )
      .map(identityFor);

    if (!server && choices.length > 1)
      return { target, relationship, server, choices };

    let companion = server ?? choices[0] ?? fallback;

    if (!server && choices.length === 0) {
      const unavailable = (candidate: TargetIdentity) =>
        occupied(candidate) || explicit.has(keyFor(candidate));

      let suffix = 2;

      while (unavailable(companion)) {
        companion = identityFor({
          kind: fallback.kind,
          name: `${fallback.kind}-${suffix++}`,
        });
      }
    }

    for (const claim of claims) claimed.add(`${keyFor(companion)} ${claim}`);

    return { target, relationship, server: companion, choices };
  });
};

const configuredTargets = (
  catalog: RecipeBuilderCatalog,
  selection: ServerSelection,
) =>
  selection.targets.filter(
    (target) =>
      Option.isSome(decodeIdentity(target)) &&
      !needsModuleChoice(catalog, target),
  );

export const mcpServerAssignment = (
  catalog: RecipeBuilderCatalog | undefined,
  target: TargetInstance,
  selection: ServerSelection,
) =>
  catalog &&
  assignMcpServers(catalog, {
    ...selection,
    targets: configuredTargets(catalog, selection),
  }).find((assignment) => assignment.target.id === target.id);

export const mcpUiPending = (
  values: RecipeBuilderFormValues,
  catalog: RecipeBuilderCatalog | undefined,
) =>
  catalog !== undefined &&
  assignMcpServers(catalog, {
    ...values,
    targets: configuredTargets(catalog, values),
  }).some(({ server }) => server === undefined);

const companionBindings = (
  catalog: RecipeBuilderCatalog,
  target: TargetInstance,
  relationship: Relationship,
  server: TargetIdentity,
): Array<DependencyBinding> => {
  // A shared server finds each UI through its connection, so it takes no binding.
  const bindings: Array<DependencyBinding> = relationship.shared
    ? []
    : [
        {
          owner: server,
          moduleId: viewId,
          role: relationship.reverseRole,
          target: identityFor(target),
        },
      ];

  const keyFor = (owner: Owner) => identityKey(catalog, owner);

  if (keyFor(server) === keyFor(relationship.fallback)) return bindings;

  bindings.push({ ...forwardRole(target, relationship), target: server });

  return bindings;
};

export const mcpUiPreviewSelection = (
  values: RecipeBuilderFormValues,
  catalog: RecipeBuilderCatalog,
) => {
  const configured = configuredTargets(catalog, values);

  const assignments = assignMcpServers(catalog, {
    ...values,
    targets: configured,
  });

  const pending = new Set(
    assignments.flatMap(({ target, server }) => (server ? [] : [target.id])),
  );

  const targets = configured.filter(({ id }) => !pending.has(id));
  const keyFor = (owner: Owner) => identityKey(catalog, owner);

  const omitted = new Set(
    values.targets.filter((target) => !targets.includes(target)).map(keyFor),
  );

  // A shared server's UI binding from an older recipe becomes the UI's server binding.
  const sharedViews = new Set(
    assignments.flatMap(({ target, relationship }) =>
      relationship.shared ? [keyFor(target)] : [],
    ),
  );

  const reassigned = assignments.flatMap(({ target, relationship, server }) =>
    server ? [{ ...forwardRole(target, relationship), server }] : [],
  );

  const explicit = (values.bindings ?? []).filter(
    (binding) =>
      !reassigned.some(
        (assignment) =>
          sameBindingRole(binding, assignment, keyFor) &&
          keyFor(binding.target) !== keyFor(assignment.server),
      ) &&
      !omitted.has(keyFor(binding.owner)) &&
      !omitted.has(keyFor(binding.target)) &&
      !(
        binding.moduleId === viewId &&
        binding.role === "view" &&
        sharedViews.has(keyFor(binding.target))
      ),
  );

  const bindings = [...explicit];

  for (const { target, relationship, server } of assignments) {
    if (!server) continue;

    for (const binding of companionBindings(
      catalog,
      target,
      relationship,
      server,
    )) {
      if (!explicit.some((entry) => sameBindingRole(entry, binding, keyFor)))
        bindings.push(binding);
    }
  }

  return { targets, bindings };
};
