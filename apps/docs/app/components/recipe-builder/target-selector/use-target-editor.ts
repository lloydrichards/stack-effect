import { BlueprintNode } from "@repo/domain/Blueprint";
import {
  TargetIdentity,
  TargetKind,
  targetPathsOverlap,
} from "@repo/domain/Catalog";
import { useSelector } from "@tanstack/react-form";
import { batch } from "@tanstack/store";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useRef, useState } from "react";
import { trackEvent } from "~/lib/analytics";
import { recipeBuilderRpcError } from "../../../atom/recipe-builder-atom";
import { CatalogModule } from "../../../workers/recipe-builder/domain";
import {
  ownerKey,
  resolvedOwnerKey,
  type SupportConfiguration,
  type TargetInstance,
} from "../form";
import { usePresetTargets } from "../preset-targets";
import {
  useRecipeBuilderCatalog,
  useRecipeBuilderFormContext,
  useRecipeBuilderPreview,
} from "../recipe-builder-context";
import {
  makeTargetInstance,
  removeModuleSupportSelections,
  removeTargetAndDependencies,
  removeTargetSupportSelections,
  toggleSupportSelection,
  toggleTargetModule,
} from "./state";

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
        const fallback =
          dependency._tag === "required-target"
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
  const requiredModuleNodes = new Set(
    blueprint?.edges
      .filter(({ reason }) => reason === "required-module")
      .map(({ to }) => to),
  );
  const resolvedTargets =
    blueprint?.nodes.filter(BlueprintNode.guards.target) ?? [];
  const requiredModulesByTarget = new Map<string, string[]>();
  for (const node of blueprint?.nodes ?? []) {
    if (node._tag !== "attached-module" || !requiredModuleNodes.has(node.id))
      continue;
    const modules = requiredModulesByTarget.get(node.targetId) ?? [];
    modules.push(node.moduleId);
    requiredModulesByTarget.set(node.targetId, modules);
  }

  const targets = [...explicitTargets];
  const explicitOwners = new Set(explicitTargets.map(keyFor));
  const visibleTargets = new Map<string, TargetIdentity>(
    resolvedTargets.map(({ id, identity }) => [id, identity]),
  );
  for (const [id, entries] of roles) {
    const identity = entries[0]?.identity;
    if (identity && !visibleTargets.has(id)) visibleTargets.set(id, identity);
  }
  for (const [id, identity] of visibleTargets) {
    const rowId = `resolved:${id}`;
    if (
      identity.kind === "workspace" ||
      explicitOwners.has(keyFor(identity)) ||
      explicitTargets.some((target) => target.id === rowId)
    )
      continue;
    targets.push({
      id: rowId,
      kind: identity.kind,
      name: identity.name,
      modules: [],
      addedByDependency: true,
    });
  }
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
  const activeTarget = targets.find((target) => target.id === activeId);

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

  const toggleModule = (module: CatalogModule) => {
    if (activeTarget === undefined || catalog === undefined) return;
    const activeModules =
      catalog.targetModules.find(
        (entry) =>
          ownerKey(entry.owner) ===
          ownerKey(
            catalogOwnersByTargetId.get(activeTarget.id) ?? activeTarget,
          ),
      )?.modules ?? [];
    const selected = activeTarget.modules.includes(module.id);

    const target =
      activeTargetIndex >= 0
        ? activeTarget
        : {
            ...activeTarget,
            id: `${activeTarget.kind}-${nextId()}`,
            addedByDependency: undefined,
          };
    batch(() => {
      form.setFieldValue("supportSelections", (current) =>
        selected
          ? removeModuleSupportSelections(
              current,
              activeTarget,
              module,
              activeModules,
            )
          : current,
      );
      form.setFieldValue("targets", (current) =>
        toggleTargetModule(
          target === activeTarget ? current : [...current, target],
          target,
          module,
          activeModules,
          catalog,
          nextId,
        ),
      );
    });
    if (target !== activeTarget) setActiveId(target.id);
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
      return;
    const id = `${kind}-${nextId()}`;
    form.setFieldValue("targets", (current) => [
      ...current,
      makeTargetInstance(id, definition, targets, definitions),
    ]);
    trackEvent("recipe-target-added", {
      target_kind: kind,
      target_count: targets.length + 1,
      first_target: targets.length === 0,
    });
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

  const removeTarget = (id: string) => {
    const index = explicitTargets.findIndex((target) => target.id === id);
    const remaining = removeTargetAndDependencies(explicitTargets, id);
    const removed = explicitTargets.filter(
      (target) => !remaining.some((candidate) => candidate.id === target.id),
    );
    const focusId = remaining[Math.min(index, remaining.length - 1)]?.id;
    batch(() => {
      form.setFieldValue("targets", remaining);
      form.setFieldValue("supportSelections", (current) =>
        removeTargetSupportSelections(current, removed),
      );
    });
    if (id === activeId) setActiveId(focusId);
    window.requestAnimationFrame(() =>
      targetButtons.current.get(focusId ?? "")?.focus(),
    );
  };

  return {
    activeRequiredModules: activeTarget
      ? requiredModulesByTarget.get(keyFor(activeTarget))
      : undefined,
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
