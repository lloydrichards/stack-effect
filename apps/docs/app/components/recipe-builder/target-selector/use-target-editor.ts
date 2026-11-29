import { BlueprintNode } from "@repo/domain/Blueprint";
import {
  CAFE_APP_BINDING_MODULE,
  CAFE_PRESET_MODULE,
  TargetIdentity,
  TargetKind,
  targetPathsOverlap,
  isCafeAppKind,
} from "@repo/domain/Catalog";
import { useSelector } from "@tanstack/react-form";
import { batch } from "@tanstack/store";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useRef, useState } from "react";
import { trackEvent } from "~/lib/analytics";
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
  cafeDependencyPathCollision,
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
  const blueprint = Option.getOrUndefined(
    AsyncResult.value(previewResult),
  )?.blueprint;
  const defaultNameFor = (kind: string) =>
    catalog?.targets.find((target) => target.kind === kind)?.defaultName;
  const keyFor = (target: Parameters<typeof ownerKey>[0]) =>
    resolvedOwnerKey(target, defaultNameFor(target.kind));
  const cafeSelected = useSelector(form.store, (state) =>
    state.values.developerExperienceModules.includes(CAFE_PRESET_MODULE),
  );
  const presetTargets = new Map(
    usePresetTargets().flatMap(({ preset, targets }) =>
      targets.map(({ identity }) => [keyFor(identity), preset]),
    ),
  );
  const cafePreset = cafeSelected
    ? catalog?.targetModules
        .find(({ owner }) => owner.kind === "workspace")
        ?.modules.find(({ id }) => id === CAFE_PRESET_MODULE)
    : undefined;
  const boundCafeKinds = new Set(
    explicitTargets
      .filter(({ modules }) => modules.includes(CAFE_APP_BINDING_MODULE))
      .map(({ kind }) => kind),
  );
  const cafeApps = new Map(
    cafePreset?.dependencies.flatMap((dependency) => {
      if (dependency._tag !== "required-module" || dependency.target === "self")
        return [];
      const { target } = dependency;
      return isCafeAppKind(target.kind) && !boundCafeKinds.has(target.kind)
        ? [[keyFor(target), target] as const]
        : [];
    }),
  );
  const isCafeApp = (target: TargetInstance) =>
    cafeSelected &&
    isCafeAppKind(target.kind) &&
    (target.modules.includes(CAFE_APP_BINDING_MODULE) ||
      cafeApps.has(keyFor(target)));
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
  for (const [id, identity] of cafeApps) {
    if (!visibleTargets.has(id)) visibleTargets.set(id, identity);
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
  const cafeWorker = targets.find(
    (target) => target.kind === "cloudflare-worker" && isCafeApp(target),
  );
  const cafeCollisionFor = (module: CatalogModule) =>
    cafeWorker
      ? cafeDependencyPathCollision(
          module,
          cafeWorker,
          explicitTargets,
          catalog,
        )
      : undefined;
  const cafeWorkerCollisions = cafeWorker
    ? explicitTargets.flatMap((target) => {
        const owner = catalogOwnersByTargetId.get(target.id) ?? target;
        const modules =
          catalog?.targetModules.find(
            (entry) => ownerKey(entry.owner) === ownerKey(owner),
          )?.modules ?? [];
        return modules
          .filter((module) => target.modules.includes(module.id))
          .flatMap((module) => {
            const collision = cafeCollisionFor(module);
            return collision ? [{ ...collision, source: module.title }] : [];
          });
      })
    : [];
  const pendingRequirements = new Map<string, string>();
  for (const { target, moduleId, source } of cafeWorkerCollisions) {
    const id = keyFor(target);
    pendingRequirements.set(id, source);
    if (!explicitOwners.has(id) && !visibleTargets.has(id)) {
      targets.push({
        id: `resolved:${id}`,
        kind: target.kind,
        name: target.name,
        modules: [],
        addedByDependency: true,
      });
      visibleTargets.set(id, target);
    }
    if (moduleId) {
      const modules = requiredModulesByTarget.get(id) ?? [];
      requiredModulesByTarget.set(id, [...new Set([...modules, moduleId])]);
    }
  }
  const cafeWorkerNameError = cafeWorkerCollisions[0]
    ? `Rename the CAFE Worker. A selected module requires ${cafeWorkerCollisions[0].path}.`
    : undefined;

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
      identity.toPath(defaultNameFor(target.kind)),
    ).pipe(Option.getOrUndefined);
  const defaultWorkerPath = new TargetIdentity({
    kind: TargetKind.make("cloudflare-worker"),
    name: "",
  }).toPath(defaultNameFor("cloudflare-worker"));
  const canMoveCafeWorker = (target: TargetInstance) =>
    target.id === cafeWorker?.id &&
    cafeWorkerNameError !== undefined &&
    !target.requirements?.length &&
    !targets.some((other) => {
      const path = targetPathFor(other);
      return (
        other.id !== target.id &&
        path !== undefined &&
        targetPathsOverlap(path, defaultWorkerPath)
      );
    });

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

  const renameCafeApp = (target: TargetInstance, name: string) => {
    if (name === target.name) return;
    const existing = explicitTargets.some(({ id }) => id === target.id);
    const renamed: TargetInstance = {
      ...target,
      name,
      modules: [...new Set([...target.modules, CAFE_APP_BINDING_MODULE])],
      addedByDependency: undefined,
      cafeAddedTarget: existing ? target.cafeAddedTarget : true,
    };
    form.setFieldValue("targets", (current) =>
      existing
        ? current.map((item) => (item.id === target.id ? renamed : item))
        : [...current, renamed],
    );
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
    ),
    activeTargetIndex,
    presetNameFor: (target: Parameters<typeof ownerKey>[0]) =>
      presetTargets.get(keyFor(target))?.title ??
      (cafeApps.has(keyFor(target)) ? cafePreset?.title : undefined),
    addTarget,
    cafeWorker,
    cafeCollisionFor,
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
              source.moduleId === CAFE_PRESET_MODULE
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
    pendingRequirementFor: (target: TargetInstance) =>
      pendingRequirements.get(keyFor(target)),
    defaultWorkerPath,
    canMoveCafeWorker,
    moveCafeWorker: (target: TargetInstance) => {
      if (!canMoveCafeWorker(target)) return;
      renameCafeApp(target, "");
      window.requestAnimationFrame(() =>
        targetButtons.current.get(target.id)?.focus(),
      );
    },
    nameErrorFor: (target: TargetInstance) =>
      target.id === cafeWorker?.id ? cafeWorkerNameError : undefined,
    isCafeApp,
    renameCafeApp,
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
