import { CatalogReader } from "@repo/catalog/Catalog";
import {
  Blueprint,
  type BlueprintAttachedModuleNode,
  type BlueprintEdge,
  BlueprintError,
  BlueprintNode,
  type BlueprintTargetNode,
  type CatalogNotFound,
  makeBlueprintEdge,
  toAttachedModuleNodeId,
} from "@repo/domain/Blueprint";
import {
  bindModuleDependencyTarget,
  CatalogIssueSubject,
  defaultSupportedRuntimes,
  type ModuleCapability,
  ModuleDependency,
  type ModuleDependencyTarget,
  type ModuleId,
  type TargetDefinition,
  type TargetIdentity,
} from "@repo/domain/Catalog";
import {
  dependencyBindingFor,
  type DependencyBinding,
  type Selection,
} from "@repo/domain/Selection";
import type { StackConfig } from "@repo/domain/StackConfig";
import {
  Array as Arr,
  Effect,
  HashMap,
  Option,
  Predicate,
  Ref,
  SchemaIssue,
} from "effect";

const formatSchemaIssue = SchemaIssue.makeFormatterDefault();

type ResolutionState = {
  targets: HashMap.HashMap<string, BlueprintTargetNode>;
  attachedModules: HashMap.HashMap<string, BlueprintAttachedModuleNode>;
  edges: HashMap.HashMap<string, BlueprintEdge>;
};

type SelectedTarget = Selection["targets"][number];

const appendEdge = (stateRef: Ref.Ref<ResolutionState>, edge: BlueprintEdge) =>
  Ref.update(stateRef, (s) =>
    HashMap.has(s.edges, edge.id)
      ? s
      : { ...s, edges: HashMap.set(s.edges, edge.id, edge) },
  );

const connectedTargetOwners = (
  state: ResolutionState,
  module: BlueprintAttachedModuleNode,
  fromModule: ModuleId,
  kind: string,
) =>
  [...HashMap.values(state.attachedModules)].flatMap((source) =>
    source.moduleId === fromModule &&
    HashMap.has(
      state.edges,
      makeBlueprintEdge("required-module", source.id, module.id).id,
    )
      ? Option.toArray(
          HashMap.get(state.targets, source.targetId).pipe(
            Option.filter((owner) => owner.identity.kind === kind),
          ),
        )
      : [],
  );

// Selected modules first, then the target's required modules, without repeats.
const moduleIdsOf = (target: SelectedTarget, definition: TargetDefinition) =>
  Arr.dedupe([
    ...target.modules.map((moduleSelection) => moduleSelection.id),
    ...(definition.requiredModules ?? []),
  ]);

const ensureModuleSupportedOn = Effect.fnUntraced(function* (
  catalog: CatalogReader["Service"],
  target: TargetIdentity,
  moduleId: ModuleId,
) {
  const isSupported = yield* catalog.isSupportedOn(moduleId, target);

  if (!isSupported)
    return yield* new BlueprintError({
      message: `Unsupported target-module combination: ${target.toKey()} requires module ${moduleId}`,
    });
});

const validateTarget = Effect.fnUntraced(function* (
  catalog: CatalogReader["Service"],
  target: SelectedTarget,
) {
  const definition = yield* catalog.getTarget(target.identity.kind);

  const duplicate = target.modules.find((moduleSelection, index) =>
    target.modules
      .slice(0, index)
      .some((earlier) => earlier.id === moduleSelection.id),
  );

  if (duplicate !== undefined)
    return yield* new BlueprintError({
      message: `Duplicate module selection: ${target.identity.toKey()} requires module ${duplicate.id}`,
    });

  yield* Effect.forEach(
    moduleIdsOf(target, definition),
    (moduleId) => ensureModuleSupportedOn(catalog, target.identity, moduleId),
    { discard: true },
  );
});

const validateSelection = Effect.fnUntraced(function* (
  selection: Selection,
  catalog: CatalogReader["Service"],
) {
  const selected = new Set<string>();

  for (const target of selection.targets) {
    const targetKey = target.identity.toKey();

    if (selected.has(targetKey))
      return yield* new BlueprintError({
        message: `Duplicate target selection: ${targetKey}`,
      });
    selected.add(targetKey);
    yield* validateTarget(catalog, target);
  }
});

const ensureRuntimeSupported = Effect.fnUntraced(function* (
  catalog: CatalogReader["Service"],
  config: StackConfig,
  node: BlueprintNode,
) {
  const isTarget = Predicate.isTagged(node, "target");

  const definition = isTarget
    ? yield* catalog.getTarget(node.identity.kind)
    : yield* catalog.getModule(node.moduleId);

  const supportedRuntimes =
    definition.supportedRuntimes ?? defaultSupportedRuntimes;

  if (!supportedRuntimes.includes(config.runtimeName))
    return yield* new BlueprintError({
      message: `Runtime ${config.runtimeName} does not support ${isTarget ? `target ${node.identity.kind}` : `module ${node.moduleId}`}.`,
    });
});

const resolveSelection = Effect.fnUntraced(function* (
  selection: Selection,
  catalog: CatalogReader["Service"],
  targets: HashMap.HashMap<string, BlueprintTargetNode>,
) {
  const stateRef = yield* Ref.make<ResolutionState>({
    targets,
    attachedModules: HashMap.empty(),
    edges: HashMap.empty(),
  });

  const usedBindings = new Set<DependencyBinding>();

  const connectedTargets: Array<
    Effect.Effect<unknown, BlueprintError | CatalogNotFound>
  > = [];

  const ensureTarget = Effect.fnUntraced(function* (
    identity: TargetIdentity,
    requested = identity,
  ) {
    const current = yield* Ref.get(stateRef).pipe(
      Effect.map((s) => HashMap.get(s.targets, identity.toKey())),
    );

    if (Option.isSome(current)) return current.value;

    yield* catalog.getTarget(identity.kind);

    const next = BlueprintNode.cases.target.make({
      id: identity.toKey(),
      // oxlint-disable-next-line typescript/no-unsafe-assignment -- The generator parameter default loses the target identity type.
      identity: requested,
    });

    yield* Ref.update(stateRef, (s) => ({
      ...s,
      targets: HashMap.set(s.targets, identity.toKey(), next),
    }));

    return next;
  });

  const ensureAttachedModule: (
    target: TargetIdentity,
    moduleId: ModuleId,
  ) => Effect.Effect<
    BlueprintAttachedModuleNode,
    BlueprintError | CatalogNotFound
  > = Effect.fnUntraced(function* (target: TargetIdentity, moduleId: ModuleId) {
    yield* ensureModuleSupportedOn(catalog, target, moduleId);

    const targetState = yield* ensureTarget(target);

    const attachedModuleNodeId = toAttachedModuleNodeId(
      targetState.id,
      moduleId,
    );

    const current = yield* Ref.get(stateRef).pipe(
      Effect.map((s) => HashMap.get(s.attachedModules, attachedModuleNodeId)),
    );

    if (Option.isSome(current)) {
      return current.value;
    }

    const definition = yield* catalog.getModule(moduleId);
    const state = yield* Ref.get(stateRef);

    const attachedOnTarget = [...HashMap.values(state.attachedModules)].filter(
      (attached) => attached.targetId === targetState.id,
    );

    for (const attached of attachedOnTarget) {
      const attachedDefinition = yield* catalog.getModule(attached.moduleId);

      const sharedProvider = Arr.findFirst(
        definition.provides ?? [],
        (provided) => (attachedDefinition.provides ?? []).includes(provided),
      );

      if (Option.isSome(sharedProvider)) {
        return yield* new BlueprintError({
          message: `Multiple providers selected for capability ${sharedProvider.value} on ${targetState.id}: ${attached.moduleId}, ${moduleId}. Select exactly one provider module.`,
        });
      }

      const isIncompatible =
        (definition.conflictsWith ?? []).includes(attached.moduleId) ||
        (attachedDefinition.conflictsWith ?? []).includes(moduleId);

      if (isIncompatible) {
        return yield* new BlueprintError({
          message: `Incompatible modules on ${targetState.id}: ${attached.moduleId} conflicts with ${moduleId}`,
        });
      }
    }

    const next = BlueprintNode.cases["attached-module"].make({
      id: attachedModuleNodeId,
      targetId: targetState.id,
      moduleId,
    });

    yield* Ref.update(stateRef, (s) => ({
      ...s,
      attachedModules: HashMap.set(
        s.attachedModules,
        attachedModuleNodeId,
        next,
      ),
    }));

    yield* appendEdge(
      stateRef,
      makeBlueprintEdge("owns-module", targetState.id, attachedModuleNodeId),
    );

    const placedReference = Effect.fnUntraced(function* (
      dependencyTarget: TargetIdentity,
    ) {
      if (dependencyTarget.kind === "workspace") return dependencyTarget;

      if (dependencyTarget.hasExplicitName())
        return dependencyTarget.withDefaultName();
      const definition = yield* catalog.getTarget(dependencyTarget.kind);

      return dependencyTarget.withDefaultName(definition.defaultName);
    });

    const dependencyTargetOf = (
      reference: ModuleDependencyTarget,
      role?: string,
      bindingModule = definition.id,
    ) => {
      const fallback = bindModuleDependencyTarget(target, reference);

      const binding = dependencyBindingFor(
        selection.bindings ?? [],
        { owner: target, moduleId: bindingModule, role },
        fallback,
      );

      if (binding !== undefined) {
        usedBindings.add(binding);

        return binding.target;
      }

      return fallback;
    };

    const requireTarget = Effect.fnUntraced(function* (
      requested: TargetIdentity,
      role?: string,
      bindingModule = definition.id,
    ) {
      const identity = yield* placedReference(requested);
      const requiredTarget = yield* ensureTarget(identity, requested);

      const bound = [...usedBindings].some(
        (binding) =>
          binding.owner.toKey() === target.toKey() &&
          binding.moduleId === bindingModule &&
          binding.role === role,
      );

      if (bound && identity.kind !== "workspace") {
        const { defaultName, placement } = yield* catalog.getTarget(
          identity.kind,
        );

        const path = requested.toPath(defaultName, placement);
        const existing = requiredTarget.identity.toPath(defaultName, placement);

        if (path !== existing)
          return yield* new BlueprintError({
            message: `Target binding for ${definition.id}/${role} requests ${path}, but ${identity.toKey()} already uses ${existing}.`,
          });
      }

      yield* appendEdge(
        stateRef,
        makeBlueprintEdge(
          "required-target",
          attachedModuleNodeId,
          requiredTarget.id,
          role,
        ),
      );

      return identity;
    });

    const requireModule = Effect.fnUntraced(function* (
      dependencyTarget: TargetIdentity,
      requiredModuleId: ModuleId,
      role?: string,
      bindingModule?: ModuleId,
    ) {
      // NOTE: Required modules emit both target and module edges so graph consumers can see the full closure.
      const identity = yield* requireTarget(
        dependencyTarget,
        role,
        bindingModule,
      );

      const requiredModule = yield* ensureAttachedModule(
        identity,
        requiredModuleId,
      );

      yield* appendEdge(
        stateRef,
        makeBlueprintEdge(
          "required-module",
          attachedModuleNodeId,
          requiredModule.id,
        ),
      );
    });

    const requireCapability = Effect.fnUntraced(function* (
      dependencyTarget: TargetIdentity,
      capability: ModuleCapability,
      role?: string,
    ) {
      const identity = yield* placedReference(dependencyTarget);

      const selectedTarget = Arr.findFirst(
        selection.targets,
        (selected) => selected.identity.toKey() === identity.toKey(),
      );

      const candidates = { capability, target: identity };

      // Only providers the requester's catalog may reference, as in compose.
      const referenceable = new Set(
        catalog
          .getCapabilityProviders({
            ...candidates,
            requestingModuleIds: [moduleId],
          })
          .map(({ id }) => id),
      );

      const selectedProviders = Option.isSome(selectedTarget)
        ? Arr.intersection(
            selectedTarget.value.modules.map(({ id }) => id),
            catalog.getCapabilityProviders(candidates).map(({ id }) => id),
          )
        : [];

      const providers = selectedProviders.filter((id) => referenceable.has(id));

      const unreachable = selectedProviders.filter(
        (id) => !referenceable.has(id),
      );

      const providerId = providers[0];

      if (providers.length !== 1 || providerId === undefined) {
        const ignored = unreachable.map((id) => {
          const subject = CatalogIssueSubject.cases.module.make({ id });
          const source = Option.getOrUndefined(catalog.getSource(subject));

          return ` Ignored ${id} from catalog ${source ?? "unknown"}, which ${moduleId} cannot reference.`;
        });

        return yield* new BlueprintError({
          message: `Unresolved capability dependency: ${target.toKey()} requires module ${moduleId}, which needs ${capability} on ${dependencyTarget.toKey()}. Select exactly one provider module explicitly, from a catalog it can reference.${ignored.join("")}`,
        });
      }

      yield* requireModule(dependencyTarget, providerId, role);
    });

    const requireConnectedTarget = Effect.fnUntraced(function* (
      fromModule: ModuleId,
      kind: string,
      role?: string,
      cardinality?: "many",
    ) {
      const state = yield* Ref.get(stateRef);
      const connections = connectedTargetOwners(state, next, fromModule, kind);

      if (cardinality === "many") {
        if (connections.length === 0)
          return yield* new BlueprintError({
            message: `${attachedModuleNodeId}/${role} needs at least one connected ${kind} target through ${fromModule}.`,
          });
        // Each connection names its own target, so a binding for this role stays unused and is rejected.
        yield* Effect.forEach(
          connections,
          (connection) => requireTarget(connection.identity, role),
          { discard: true },
        );

        return;
      }

      const [connection] = connections;

      if (connections.length !== 1 || connection === undefined) {
        return yield* new BlueprintError({
          message: `${attachedModuleNodeId}/${role} needs exactly one connected ${kind} target through ${fromModule}.`,
        });
      }

      const requested = dependencyTargetOf(connection.identity, role);

      if ((yield* placedReference(requested)).toKey() !== connection.id) {
        return yield* new BlueprintError({
          message: `Target binding for ${attachedModuleNodeId}/${role} must match its connected target ${connection.id}.`,
        });
      }

      yield* requireTarget(requested, role);
    });

    yield* Effect.forEach(
      definition.dependencies,
      ModuleDependency.match({
        "required-target": (dep) => {
          if (dep.fromModule === undefined)
            return requireTarget(
              dependencyTargetOf(dep.identity, dep.role),
              dep.role,
            );
          // The requesting module's edge is available after the module walk.
          connectedTargets.push(
            requireConnectedTarget(
              dep.fromModule,
              dep.identity.kind,
              dep.role,
              dep.cardinality,
            ),
          );

          return Effect.void;
        },
        "required-module": (dep) =>
          requireModule(
            dependencyTargetOf(dep.target, dep.role, dep.bindingModule),
            dep.moduleId,
            dep.role,
            dep.bindingModule,
          ),
        "required-capability": (dep) =>
          requireCapability(
            dependencyTargetOf(dep.target, dep.role),
            dep.capability,
            dep.role,
          ),
      }),
      { discard: true },
    );

    return next;
  });

  const attachSelectedTarget = Effect.fnUntraced(function* (
    target: SelectedTarget,
  ) {
    const definition = yield* catalog.getTarget(target.identity.kind);
    yield* Effect.forEach(
      moduleIdsOf(target, definition),
      (moduleId) => ensureAttachedModule(target.identity, moduleId),
      { discard: true },
    );
  });

  yield* Effect.forEach(selection.targets, attachSelectedTarget, {
    discard: true,
  });
  yield* Effect.forEach(connectedTargets, (resolve) => resolve, {
    discard: true,
  });

  const unused = selection.bindings?.find(
    (binding) => !usedBindings.has(binding),
  );

  if (unused !== undefined)
    return yield* new BlueprintError({
      message: `Invalid or duplicate target binding for ${unused.owner.toKey()}#${unused.moduleId}/${unused.role}.`,
    });

  return yield* Ref.get(stateRef);
});

/** @internal */
export const make = Effect.gen(function* () {
  const catalog = yield* CatalogReader;

  const resolve = Effect.fn("BlueprintResolver.resolve")(function* (
    requested: Selection,
    config?: StackConfig,
  ) {
    const selected = yield* Effect.forEach(
      requested.targets,
      ({ identity, modules }) =>
        Effect.map(catalog.getTarget(identity.kind), ({ defaultName }) => ({
          identity:
            identity.kind === "workspace"
              ? identity
              : identity.withDefaultName(defaultName),
          modules,
          requested: identity,
        })),
    );

    const bindings = yield* Effect.forEach(
      requested.bindings ?? [],
      (binding) =>
        Effect.map(
          catalog.getTarget(binding.owner.kind),
          ({ defaultName }) => ({
            ...binding,
            owner: binding.owner.withDefaultName(defaultName),
          }),
        ),
    );

    const selection = { targets: selected, bindings };
    yield* validateSelection(selection, catalog);

    const selectedNodes = HashMap.fromIterable(
      selected.map(({ identity, requested }) => {
        const id = identity.toKey();

        return [
          id,
          BlueprintNode.cases.target.make({ id, identity: requested }),
        ] as const;
      }),
    );

    const finalState = yield* resolveSelection(
      selection,
      catalog,
      selectedNodes,
    );

    const targets = [...HashMap.values(finalState.targets)];

    const owned = yield* Effect.forEach(
      targets.filter(({ identity }) => identity.kind !== "workspace"),
      ({ id, identity }) =>
        Effect.map(catalog.getTarget(identity.kind), ({ defaultName }) => ({
          id,
          packageName: identity.withDefaultName(defaultName).toPackageName(),
        })),
    );

    const collisions = owned.flatMap((left, index) =>
      owned
        .slice(index + 1)
        .filter(
          (right) =>
            left.packageName.toLowerCase() === right.packageName.toLowerCase(),
        )
        .map(
          (right) =>
            `${left.id} (${left.packageName}) and ${right.id} (${right.packageName})`,
        ),
    );

    if (collisions.length > 0)
      return yield* new BlueprintError({
        message: `Overlapping target ownership: ${collisions.join("; ")}`,
      });

    const blueprint = yield* Blueprint.makeEffect({
      nodes: [...targets, ...HashMap.values(finalState.attachedModules)],
      edges: [...HashMap.values(finalState.edges)],
      // oxlint-disable-next-line anti-slop/no-conditional-empty-object-spread -- Blueprint.bindings is an exact optional key.
      ...(bindings.length ? { bindings } : {}),
    }).pipe(
      Effect.mapError(
        (cause) =>
          new BlueprintError({
            message: `Invalid resolved Blueprint: ${formatSchemaIssue(cause)}`,
            cause,
          }),
      ),
    );

    if (config !== undefined)
      yield* Effect.forEach(
        blueprint.nodes,
        (node) => ensureRuntimeSupported(catalog, config, node),
        { discard: true },
      );

    return blueprint.toSorted();
  });

  return { resolve };
});
