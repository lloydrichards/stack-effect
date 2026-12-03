import { BlueprintNode } from "@repo/domain/Blueprint";
import {
  ModuleDependency,
  TargetIdentity,
  TargetKind,
  targetPathsOverlap,
} from "@repo/domain/Catalog";
import { useSelector } from "@tanstack/react-form";
import { batch } from "@tanstack/store";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useEffect, useRef, useState } from "react";
import { trackEvent } from "~/lib/analytics";
import { recipeBuilderRpcError } from "../../../atom/recipe-builder-atom";
import type { CatalogModule } from "../../../workers/recipe-builder/domain";
import { useDatabaseTarget } from "../database-selector";
import {
  type ownerKey,
  resolvedOwnerKey,
  type SupportConfiguration,
  type TargetInstance,
} from "../form";
import {
  bindMcpUiServer,
  declaresMcpUiConnection,
  mcpServerAssignment,
  sameBindingRole,
} from "../mcp-ui-selection";
import {
  modulesDependingOn,
  modulesForTarget,
  projectDatabaseOptions,
  sharesCapability,
} from "../module-choices";
import { usePresetTargets } from "../preset-targets";
import {
  useRecipeBuilderCatalog,
  useRecipeBuilderFormContext,
  useRecipeBuilderPreview,
} from "../recipe-builder-context";
import { foreignRequirements } from "./dependency-requirements";
import {
  makeTargetInstance,
  removeModuleSupportSelections,
  removeTargetAndDependencies,
  removeTargetSupportSelections,
  toggleSupportSelection,
  toggleTargetModule,
} from "./state";

const targetRows = (
  explicit: ReadonlyArray<TargetInstance>,
  visible: ReadonlyArray<TargetIdentity>,
  keyFor: (owner: Pick<TargetInstance, "kind" | "name">) => string,
  workspaceModules: ReadonlyArray<string> | undefined,
): ReadonlyArray<TargetInstance> => {
  const owned = new Set(explicit.map(keyFor));

  const resolved = new Map(
    visible.map((identity) => [keyFor(identity), identity]),
  );

  return [
    ...explicit,
    ...[...resolved].flatMap(([key, identity]) =>
      owned.has(key) || (identity.kind === "workspace" && !workspaceModules)
        ? []
        : [
            {
              id: `resolved:${key}`,
              kind: identity.kind,
              name: identity.name,
              modules:
                identity.kind === "workspace" ? (workspaceModules ?? []) : [],
              addedByDependency: true,
            },
          ],
    ),
  ];
};

export const useTargetEditor = () => {
  const form = useRecipeBuilderFormContext();

  const { catalog, catalogFailed, catalogOwnersByTargetId } =
    useRecipeBuilderCatalog();

  const explicitTargets = useSelector(
    form.store,
    (state) => state.values.targets,
  );

  const { previewResult } = useRecipeBuilderPreview();

  const failure = AsyncResult.isFailure(previewResult)
    ? recipeBuilderRpcError(previewResult.cause)
    : undefined;

  const blueprint =
    failure?.blueprint ??
    Option.getOrUndefined(AsyncResult.value(previewResult))?.blueprint;

  const definitionFor = (kind: string) =>
    catalog?.targets.find((target) => target.kind === kind);

  const defaultNameFor = (kind: string) => definitionFor(kind)?.defaultName;

  const keyFor = (target: Parameters<typeof ownerKey>[0]) =>
    resolvedOwnerKey(target, defaultNameFor(target.kind));

  const selectedPresets = useSelector(
    form.store,
    (state) => state.values.developerExperienceModules,
  );

  const bindings = useSelector(form.store, (state) => state.values.bindings);

  const presetTargets = new Map(
    usePresetTargets().flatMap(({ preset, targets }) =>
      targets.map(({ identity }) => [keyFor(identity), preset]),
    ),
  );

  const presetModules =
    catalog?.targetModules
      .find(({ owner }) => owner.kind === "workspace")
      ?.modules.filter(
        ({ id }) =>
          selectedPresets.includes(id) &&
          catalog.configuration.presets.some(({ value }) => value === id),
      ) ?? [];

  const roles = Map.groupBy(
    presetModules.flatMap((preset) =>
      preset.dependencies.flatMap((dependency) => {
        const fallback = ModuleDependency.guards["required-target"](dependency)
          ? dependency.identity
          : dependency.target;

        const { role } = dependency;

        if (role === undefined || fallback === "self") return [];

        const explicit = bindings?.find(
          (binding) =>
            binding.moduleId === preset.id &&
            binding.role === role &&
            binding.owner.kind === "workspace",
        )?.target;

        const identity = explicit ?? fallback;

        return [{ preset, role, identity }];
      }),
    ),
    ({ identity }) => keyFor(identity),
  );

  const isPresetTarget = (target: TargetInstance) => roles.has(keyFor(target));

  const requiredEdges =
    blueprint?.edges.filter(({ reason }) => reason === "required-module") ?? [];

  const requiredModuleNodes = new Set(requiredEdges.map(({ to }) => to));

  const resolvedTargets =
    blueprint?.nodes.filter(BlueprintNode.guards.target) ?? [];

  const requiredModulesByTarget = new Map<string, string[]>();

  const attachedNodes =
    blueprint?.nodes.filter(BlueprintNode.guards["attached-module"]) ?? [];

  const attachedModules = new Map<string, (typeof attachedNodes)[number]>(
    attachedNodes.map((node) => [node.id, node]),
  );

  for (const id of requiredModuleNodes) {
    const node = attachedModules.get(id);

    if (!node) continue;
    const modules = requiredModulesByTarget.get(node.targetId) ?? [];
    modules.push(node.moduleId);
    requiredModulesByTarget.set(node.targetId, modules);
  }

  const foreign = foreignRequirements(blueprint, catalog, bindings);
  const providerChoice = failure?.providerChoice;
  const database = useDatabaseTarget(keyFor);
  const { isDatabaseTarget } = database;
  const workspace = { kind: "workspace", name: "" };

  const workspaceProviderSelected = modulesForTarget(catalog, workspace).some(
    ({ id, provides }) =>
      Boolean(provides?.length) && selectedPresets.includes(id),
  );

  const workspaceModules =
    providerChoice?.target.kind === workspace.kind || workspaceProviderSelected
      ? selectedPresets
      : undefined;

  const targets = targetRows(
    explicitTargets,
    [
      ...Array.from(roles.values()).flatMap(([entry]) =>
        entry ? [entry.identity] : [],
      ),
      ...resolvedTargets.map(({ identity }) => identity),
      ...(providerChoice ? [providerChoice.target] : []),
    ],
    keyFor,
    workspaceModules,
  );

  const conflict = failure?.ownershipConflict;

  const conflictingOwner = (target: TargetInstance) => {
    const id = keyFor(target);

    if (conflict?.owner.id === id) return conflict.other;

    if (conflict?.other.id === id) return conflict.owner;

    return undefined;
  };

  const supportSelections = useSelector(
    form.store,
    (state) => state.values.supportSelections,
  );

  const [activeId, setActiveId] = useState<string>();

  const pendingProviderTarget =
    providerChoice &&
    targets.find((target) => keyFor(target) === keyFor(providerChoice.target))
      ?.id;

  useEffect(() => {
    if (pendingProviderTarget) setActiveId(pendingProviderTarget);
  }, [pendingProviderTarget]);
  const [settingsTargetId, setSettingsTargetId] = useState<string>();
  const nextTargetRef = useRef(0);

  const nextId = () => {
    do {
      nextTargetRef.current += 1;
    } while (
      targets.some((target) => target.id.endsWith(`-${nextTargetRef.current}`))
    );

    return nextTargetRef.current;
  };

  const targetButtons = useRef(new Map<string, HTMLButtonElement>());

  const providerFocus = useRef<
    { targetKey: string; capability: string; moduleId: string } | undefined
  >(undefined);

  const activeTarget = targets.find((target) => target.id === activeId);
  const activeTargetKey = activeTarget && keyFor(activeTarget);
  const pendingProviderKey = providerChoice && keyFor(providerChoice.target);

  useEffect(() => {
    const choice = providerFocus.current;

    if (!choice || pendingProviderKey === choice.targetKey) return;
    providerFocus.current = undefined;

    if (
      !activeId ||
      activeTargetKey !== choice.targetKey ||
      document.activeElement !== document.body
    )
      return;

    // Resolving a provider can replace the active target panel and drop focus.
    const panel = targetButtons.current.get(activeId)?.closest("li");

    const input = Array.from(
      panel?.querySelectorAll<HTMLInputElement>(
        '[data-provider-capability] input[type="radio"]',
      ) ?? [],
    ).find(
      (radio) =>
        radio.checked &&
        radio.value === choice.moduleId &&
        radio
          .closest("[data-provider-capability]")
          ?.getAttribute("data-provider-capability") === choice.capability,
    );

    input
      ?.closest("label")
      ?.querySelector<HTMLElement>('[role="radio"]')
      ?.focus();
  }, [activeId, activeTargetKey, pendingProviderKey]);

  const activeTargetIndex = explicitTargets.findIndex(
    (target) => target.id === activeId,
  );

  const resolvedActiveTarget = resolvedTargets.find(
    ({ id, identity }) =>
      activeTarget &&
      (activeTarget.id === `resolved:${id}` ||
        keyFor(identity) === keyFor(activeTarget)),
  );

  const targetPathFor = (target: TargetInstance) =>
    Option.map(Schema.decodeOption(TargetIdentity)(target), (identity) =>
      identity.toPath(
        defaultNameFor(target.kind),
        definitionFor(target.kind)?.placement,
      ),
    ).pipe(Option.getOrUndefined);

  const movePathFor = (target: TargetInstance) => {
    if (
      target.kind === "package" ||
      !isPresetTarget(target) ||
      !conflictingOwner(target) ||
      target.requirements?.length
    )
      return undefined;

    const path = new TargetIdentity({
      kind: TargetKind.make(target.kind),
      name: "",
    }).toPath(
      defaultNameFor(target.kind),
      definitionFor(target.kind)?.placement,
    );

    if (
      targetPathFor(target) === path ||
      targets.some((other) => {
        const otherPath = targetPathFor(other);

        return (
          other.id !== target.id &&
          otherPath !== undefined &&
          targetPathsOverlap(otherPath, path)
        );
      })
    )
      return undefined;

    return path;
  };

  const applyModuleToggle = (
    activeTarget: TargetInstance,
    module: CatalogModule | undefined,
    removals: ReadonlySet<string> = new Set(),
  ) => {
    if (catalog === undefined) return;

    const activeModules = modulesForTarget(
      catalog,
      catalogOwnersByTargetId.get(activeTarget.id) ?? activeTarget,
    );

    const toggles = activeModules.filter(({ id }) => removals.has(id));

    if (module) toggles.push(module);

    const currentTargets = form.store.state.values.targets;

    const existing =
      currentTargets.find(({ id }) => id === activeTarget.id) ??
      currentTargets.find(
        (candidate) => keyFor(candidate) === keyFor(activeTarget),
      );

    const target = existing ?? {
      ...activeTarget,
      id: `${activeTarget.kind}-${nextId()}`,
      addedByDependency: undefined,
    };

    batch(() => {
      let updated = existing ? currentTargets : [...currentTargets, target];

      for (const toggle of toggles) {
        const current = updated.find(({ id }) => id === target.id);

        if (!current) break;
        const selected = current.modules.includes(toggle.id);

        if (selected) {
          form.setFieldValue("supportSelections", (selections) =>
            removeModuleSupportSelections(
              selections,
              activeTarget,
              toggle,
              activeModules,
            ),
          );
        }

        if (toggle !== module && !selected) continue;
        updated = toggleTargetModule(
          updated,
          current,
          toggle,
          activeModules,
          catalog,
          nextId,
        );
      }

      const currentBindings = form.store.state.values.bindings;

      if (currentBindings?.length) {
        const removed = new Map(
          currentTargets.map((previous) => [
            keyFor(previous),
            new Set(
              previous.modules.filter(
                (id) =>
                  !updated.some(
                    (entry) =>
                      entry.id === previous.id && entry.modules.includes(id),
                  ),
              ),
            ),
          ]),
        );

        const retained = currentBindings.filter(
          ({ owner, moduleId }) => !removed.get(keyFor(owner))?.has(moduleId),
        );

        if (retained.length !== currentBindings.length)
          form.setFieldValue("bindings", retained);
      }

      form.setFieldValue("targets", updated);
    });

    if (!existing) setActiveId(target.id);
  };

  const toggleModule = (module: CatalogModule) => {
    if (!activeTarget) return;
    const requiredDatabase = database.requestProvider(activeTarget, module);

    if (requiredDatabase) {
      openDatabaseTarget(requiredDatabase.target, requiredDatabase.capability);
    } else {
      applyModuleToggle(activeTarget, module);
    }
  };

  const toggleSupportModule = (
    configuration: SupportConfiguration,
    moduleId: string,
  ) =>
    form.setFieldValue("supportSelections", (current) =>
      toggleSupportSelection(current, configuration, moduleId),
    );

  const addTarget = (kind: string) => {
    const definitions = catalog?.targets ?? [];
    const definition = definitions.find((target) => target.kind === kind);

    if (definition === undefined || definition.visibility === "internal")
      return false;
    const opensConfiguration = declaresMcpUiConnection(catalog, kind);
    const id = `${kind}-${nextId()}`;
    form.setFieldValue("targets", (current) => [
      ...current,
      makeTargetInstance(id, definition, targets, definitions),
    ]);

    if (opensConfiguration) setActiveId(id);
    trackEvent("recipe-target-added", {
      target_kind: kind,
      target_count: targets.length + 1,
      first_target: targets.length === 0,
    });

    return opensConfiguration;
  };

  const setMcpServer = (target: TargetInstance, server: TargetIdentity) => {
    const addition = bindMcpUiServer(catalog, target, server);

    if (!addition) return;
    form.setFieldValue("bindings", (current) => [
      ...(current ?? []).filter(
        (binding) => !sameBindingRole(binding, addition, keyFor),
      ),
      addition,
    ]);
  };

  const selectModuleChoice = (
    target: TargetInstance,
    module: CatalogModule | undefined,
    removals: ReadonlySet<string>,
  ) => {
    if (module && target.modules.includes(module.id)) return;

    if (target.kind === "workspace") {
      form.setFieldValue("developerExperienceModules", (current) => [
        ...current.filter((id) => !removals.has(id)),
        ...(module ? [module.id] : []),
      ]);

      return;
    }

    batch(() => {
      applyModuleToggle(target, module, removals);

      const assignment = mcpServerAssignment(
        catalog,
        target,
        form.store.state.values,
      );

      // The default server needs no binding, and saving one would pin it.
      if (
        assignment?.server &&
        keyFor(assignment.server) !== keyFor(assignment.relationship.fallback)
      )
        setMcpServer(target, assignment.server);
    });
  };

  const renameTargetBindings = (
    target: TargetInstance,
    previous: string,
    name: string,
  ) => {
    if (previous === name) return;

    const next = Schema.decodeOption(TargetIdentity)({
      kind: target.kind,
      name,
    });

    if (Option.isNone(next)) return;
    const key = keyFor({ kind: target.kind, name: previous });
    const current = form.store.state.values.bindings;

    if (!current?.length) return;
    form.setFieldValue(
      "bindings",
      current.map((binding) => ({
        ...binding,
        owner: keyFor(binding.owner) === key ? next.value : binding.owner,
        target: keyFor(binding.target) === key ? next.value : binding.target,
      })),
    );
  };

  const renamePresetTarget = (target: TargetInstance, name: string) => {
    const entries = roles.get(keyFor(target));

    if (entries === undefined || name === target.name) return;

    const next = Schema.decodeOption(TargetIdentity)({
      kind: target.kind,
      name,
    });

    if (Option.isNone(next)) return;

    const changed = new Map(
      entries.map((entry) => [`${entry.preset.id}/${entry.role}`, entry]),
    );

    const existing = explicitTargets.some(({ id }) => id === target.id);
    batch(() => {
      renameTargetBindings(target, target.name, name);
      form.setFieldValue("bindings", (current) => [
        ...(current ?? []).filter(
          (binding) =>
            binding.owner.kind !== "workspace" ||
            !changed.has(`${binding.moduleId}/${binding.role}`),
        ),
        ...Array.from(changed.values(), ({ preset, role }) => ({
          owner: new TargetIdentity({
            kind: TargetKind.make("workspace"),
            name: "",
          }),
          moduleId: preset.id,
          role,
          target: next.value,
        })),
      ]);

      if (existing)
        form.setFieldValue("targets", (current) =>
          current.map((item) =>
            item.id === target.id
              ? {
                  ...item,
                  name,
                }
              : item,
          ),
        );
    });

    if (!existing && activeId === target.id)
      setActiveId(`resolved:${keyFor(next.value)}`);
  };

  const openDatabaseTarget = (owner: TargetIdentity, capability: string) => {
    const current = form.store.state.values.targets;
    const existing = current.find((target) => keyFor(target) === keyFor(owner));
    const id = existing?.id ?? `${owner.kind}-${nextId()}`;
    form.setFieldValue(
      "targets",
      existing
        ? current.map((target) =>
            target.id === id
              ? { ...target, requestedDatabaseCapability: capability }
              : target,
          )
        : [
            ...current,
            {
              id,
              kind: owner.kind,
              name: owner.name,
              modules: [],
              requestedDatabaseCapability: capability,
            },
          ],
    );
    setActiveId(id);
  };

  const addDatabase = () => {
    const provider = database.add();

    if (provider) openDatabaseTarget(provider.target, provider.capability);
  };

  const selectDatabaseProvider = (target: TargetInstance, id: string) => {
    const modules = modulesForTarget(
      catalog,
      catalogOwnersByTargetId.get(target.id) ?? target,
    );

    const provider = modules.find((module) => module.id === id);
    const options = projectDatabaseOptions(catalog, target);
    const choice = options.find(({ moduleId }) => moduleId === id);

    if (!choice || !provider || target.modules.includes(provider.id)) return;

    const removals = modulesDependingOn(
      modules,
      new Set(
        modules
          .filter(
            (module) =>
              target.modules.includes(module.id) &&
              sharesCapability(provider, module),
          )
          .map(({ id }) => id),
      ),
      target,
      defaultNameFor(target.kind),
    );

    batch(() => {
      applyModuleToggle(target, provider, removals);

      if (target.requestedDatabaseCapability !== choice.capability) return;
      form.setFieldValue("targets", (current) =>
        current.map((candidate) =>
          candidate.id === target.id
            ? { ...candidate, requestedDatabaseCapability: undefined }
            : candidate,
        ),
      );
      const pending = database.complete(target);

      if (pending) applyModuleToggle(pending.target, pending.module);
    });
  };

  const chooseProvider = (target: TargetInstance, id: string) => {
    const choice = providerChoice?.providers.find(
      ({ moduleId }) => moduleId === id,
    );

    if (
      !choice ||
      !providerChoice ||
      keyFor(providerChoice.target) !== keyFor(target)
    )
      return;
    providerFocus.current = {
      targetKey: keyFor(target),
      capability: providerChoice.capability,
      moduleId: id,
    };

    if (target.kind === "workspace") {
      form.setFieldValue("developerExperienceModules", (current) =>
        current.includes(choice.moduleId)
          ? current
          : [...current, choice.moduleId],
      );

      return;
    }

    const module = modulesForTarget(catalog, target).find(
      ({ id }) => id === choice.moduleId,
    );

    if (module) {
      applyModuleToggle(target, module);

      return;
    }

    const existing = explicitTargets.find(
      (candidate) => keyFor(candidate) === keyFor(target),
    );

    if (existing) {
      form.setFieldValue("targets", (current) =>
        current.map((candidate) =>
          candidate.id === existing.id
            ? { ...candidate, modules: [...candidate.modules, choice.moduleId] }
            : candidate,
        ),
      );
    } else {
      const id = `${target.kind}-${nextId()}`;
      form.setFieldValue("targets", (current) => [
        ...current,
        {
          id,
          kind: target.kind,
          name: target.name,
          modules: [choice.moduleId],
        },
      ]);
      setActiveId(id);
    }
  };

  const removeTarget = (id: string) => {
    const target = targets.find((candidate) => candidate.id === id);
    const index = explicitTargets.findIndex((target) => target.id === id);

    const remaining = database.cancelRemoved(
      removeTargetAndDependencies(explicitTargets, id),
    );

    const removed = explicitTargets.filter(
      (target) => !remaining.some((candidate) => candidate.id === target.id),
    );

    const focusId = remaining[Math.min(index, remaining.length - 1)]?.id;
    batch(() => {
      form.setFieldValue("targets", remaining);

      const removedKeys = new Set(
        removed.map(keyFor).filter((key) => !roles.has(key)),
      );

      const currentBindings = form.store.state.values.bindings;

      if (removedKeys.size > 0 && currentBindings?.length)
        form.setFieldValue(
          "bindings",
          currentBindings.filter(
            ({ owner, target }) =>
              !removedKeys.has(keyFor(owner)) &&
              !removedKeys.has(keyFor(target)),
          ),
        );
      form.setFieldValue("supportSelections", (current) =>
        removeTargetSupportSelections(current, removed),
      );
    });

    if (id === activeId)
      setActiveId(target?.requestedDatabaseCapability ? undefined : focusId);
    window.requestAnimationFrame(() =>
      targetButtons.current.get(focusId ?? "")?.focus(),
    );
  };

  return {
    activeRequiredModules: activeTarget
      ? requiredModulesByTarget.get(keyFor(activeTarget))
      : undefined,
    activeForeignRequirements: activeTarget
      ? foreign.get(keyFor(activeTarget))
      : undefined,
    activeProviderChoice:
      activeTarget &&
      providerChoice &&
      keyFor(activeTarget) === keyFor(providerChoice.target)
        ? providerChoice
        : undefined,
    chooseProvider,
    activeTarget,
    activeTargetPath: resolvedActiveTarget?.identity.toPath(
      defaultNameFor(resolvedActiveTarget.identity.kind),
      definitionFor(resolvedActiveTarget.identity.kind)?.placement,
    ),
    activeTargetIndex,
    presetNameFor: (target: Parameters<typeof ownerKey>[0]) =>
      presetTargets.get(keyFor(target))?.title ??
      roles.get(keyFor(target))?.[0]?.preset.title,
    addTarget,
    addDatabase,
    canAddDatabase: database.canAdd,
    isDatabaseTarget,
    selectDatabaseProvider,
    acceptsDatabaseProvider: database.acceptsDatabaseProvider,
    selectModuleChoice,
    setMcpServer,
    renameTargetBindings,
    targetPathFor,
    requiredBy: (target: TargetInstance) => {
      const id = keyFor(target);

      const requiredFrom =
        blueprint?.edges.filter(
          (edge) => edge.to === id && edge.reason === "required-target",
        ) ?? [];

      return [
        ...new Set(
          requiredFrom.flatMap(({ from }) => {
            const source = blueprint?.nodes.find((node) => node.id === from);

            if (
              source?._tag !== "attached-module" ||
              source.targetId === id ||
              selectedPresets.includes(source.moduleId)
            )
              return [];

            const title = catalog?.targetModules
              .find(
                ({ owner, modules }) =>
                  owner.toKey() === source.targetId &&
                  modules.some(({ id }) => id === source.moduleId),
              )
              ?.modules.find(({ id }) => id === source.moduleId)?.title;

            return title ? [title] : [];
          }),
        ),
      ];
    },
    movePathFor,
    movePresetTarget: (target: TargetInstance) => {
      if (movePathFor(target) === undefined) return;
      renamePresetTarget(target, "");
      window.requestAnimationFrame(() =>
        targetButtons.current.get(target.id)?.focus(),
      );
    },
    nameErrorFor: (target: TargetInstance) => {
      const other = conflictingOwner(target);

      return other
        ? `Directory conflicts with ${other.name} at ${other.path}.`
        : undefined;
    },
    isPresetTarget,
    renamePresetTarget,
    catalog,
    catalogFailed,
    catalogOwnersByTargetId,
    registerTargetButton: (id: string, element: HTMLButtonElement | null) => {
      if (element) targetButtons.current.set(id, element);
      else targetButtons.current.delete(id);
    },
    removeTarget,
    selectTarget: (id: string | undefined) => {
      setSettingsTargetId(undefined);
      setActiveId(id);
    },
    openTargetSettings: (id: string) => {
      setActiveId(id);
      setSettingsTargetId(id);
    },
    showActiveTargetSettings:
      activeId !== undefined && activeId === settingsTargetId,
    supportSelections,
    targets,
    toggleModule,
    toggleSupportModule,
  };
};
