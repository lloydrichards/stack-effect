"use client";

import { useAtom } from "@effect/atom-react";
import {
  type CatalogSources,
  TargetIdentity,
  TargetKind,
  defaultCatalogSources,
  formatCatalogSources,
} from "@repo/domain/Catalog";
import { useSelector } from "@tanstack/react-form";
import { batch } from "@tanstack/store";
import { Option, Schema } from "effect";
import { AsyncResult, Atom } from "effect/reactivity";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
} from "react";
import {
  type CatalogAtomRequest,
  catalogAtom,
  previewAtom,
} from "../../atom/recipe-builder-atom";
import type { RecipeBuilderCatalog } from "../../workers/recipe-builder/domain";
import { officialRegistryUrl } from "../../workers/recipe-builder/registry-url";
import {
  ownerKey,
  resolvedOwnerKey,
  type RecipeBuilderFormApi,
  type RecipeBuilderFormValues,
  type TargetInstance,
  toRecipePreviewInput,
} from "./form";
import { retainCatalogSupportSelections } from "./target-selector/state";

let nextCatalogSessionId = 0;

const newCatalogSessionId = () => ++nextCatalogSessionId;

const reconcileTargetsWithCatalog = (
  targets: ReadonlyArray<TargetInstance>,
  catalog: RecipeBuilderCatalog,
) => {
  const supportedModulesByOwner = new Map(
    catalog.targetModules.map(({ owner, modules }) => [
      ownerKey(owner),
      new Set<string>(modules.map((module) => module.id)),
    ]),
  );

  const reconciliation = targets.map((target) => {
    const supported = supportedModulesByOwner.get(ownerKey(target));

    // The worker only projects owners whose kind the selected catalogs define.
    if (supported === undefined)
      return { target: undefined, removedTarget: target, removedModules: [] };

    const filteredModules = target.modules.filter((module) =>
      supported.has(module),
    );

    return {
      target:
        filteredModules.length === target.modules.length
          ? target
          : { ...target, modules: filteredModules },
      removedTarget: undefined,
      removedModules: target.modules.filter((module) => !supported.has(module)),
    };
  });

  const reconciled = reconciliation.flatMap(({ target }) =>
    target === undefined ? [] : [target],
  );

  return {
    targets:
      reconciled.length === targets.length &&
      reconciled.every((target, index) => target === targets[index])
        ? targets
        : reconciled,
    removedTargets: reconciliation.flatMap(({ removedTarget }) =>
      removedTarget === undefined ? [] : [ownerKey(removedTarget)],
    ),
    removedModules: reconciliation.flatMap(
      ({ removedModules }) => removedModules,
    ),
  };
};

const compatibilityMessage = ({
  removedTargets,
  removedModules,
}: ReturnType<typeof reconcileTargetsWithCatalog>) =>
  [
    ...(removedTargets.length === 0
      ? []
      : [
          `These targets are not provided by the selected catalogs and were removed: ${removedTargets.join(", ")}.`,
        ]),
    ...(removedModules.length === 0
      ? []
      : [
          `These modules could not be resolved in the current catalog and were removed: ${removedModules.join(", ")}.`,
        ]),
  ].join(" ") || undefined;

const reconciledFields = [
  "targets",
  "supportSelections",
  "developerExperienceModules",
  "bindings",
] as const;

type CatalogRemoval = {
  readonly sessionId: number;
  readonly catalogs: CatalogSources;
  readonly before: RecipeBuilderFormValues;
  readonly after: RecipeBuilderFormValues;
};

const canUndoRemoval = (
  removal: CatalogRemoval,
  values: RecipeBuilderFormValues,
) =>
  reconciledFields.every(
    (field) =>
      removal.before[field] === removal.after[field] ||
      removal.after[field] === values[field],
  );

export const useRecipeBuilderWorker = (
  form: RecipeBuilderFormApi,
  enabled = true,
  catalogsBeforeRemoval?: CatalogSources,
) => {
  const values = useSelector(form.store, (state) => state.values);
  const formValid = useSelector(form.store, (state) => state.isValid);
  const [catalogRequestResult, requestCatalog] = useAtom(catalogAtom);
  const [previewRequestResult, requestPreview] = useAtom(previewAtom);

  const [compatibilityNotice, setCompatibilityNotice] = useState<{
    readonly message: string;
    readonly removal: CatalogRemoval | undefined;
  }>();

  const catalogSources = values.config.catalogs ?? defaultCatalogSources;
  const sourcesKey = formatCatalogSources(catalogSources);

  const [session, setSession] = useState(() => ({
    id: newCatalogSessionId(),
    sourcesKey,
  }));

  // A different source set is a different catalog, so it starts a new session
  // during render; stale choices and previews never pair with the new sources.
  if (session.sourcesKey !== sourcesKey)
    setSession({ id: newCatalogSessionId(), sourcesKey });
  const sessionId = session.id;

  const [catalogSnapshot, setCatalogSnapshot] = useState<
    | {
        readonly request: CatalogAtomRequest;
        readonly catalog: RecipeBuilderCatalog;
      }
    | undefined
  >(undefined);

  const { targets } = values;

  const identitiesValid = targets.every((target) =>
    Option.isSome(Schema.decodeOption(TargetIdentity)(target)),
  );

  const targetIdentityKey = targets.map(ownerKey).join("\u0000");

  const catalogResult = useMemo(
    () => AsyncResult.map(catalogRequestResult, ({ catalog }) => catalog),
    [catalogRequestResult],
  );

  const catalog =
    catalogSnapshot?.request.sessionId === sessionId
      ? catalogSnapshot.catalog
      : undefined;

  const canonicalTargetKeys = targets.map((target) =>
    resolvedOwnerKey(
      target,
      catalog?.targets.find(({ kind }) => kind === target.kind)?.defaultName,
    ),
  );

  const duplicateTarget =
    new Set(canonicalTargetKeys).size !== canonicalTargetKeys.length;

  const canPreview =
    enabled &&
    formValid &&
    identitiesValid &&
    !duplicateTarget &&
    catalog !== undefined &&
    catalogSnapshot?.request.targetIdentityKey === targetIdentityKey;

  const catalogOwnersByTargetId = useMemo(
    () =>
      new Map(
        catalogSnapshot?.request.targets.map(({ id, owner }) => [id, owner]) ??
          [],
      ),
    [catalogSnapshot],
  );

  const catalogFailed =
    !catalogRequestResult.waiting &&
    AsyncResult.isFailure(catalogRequestResult);

  const previewResult = useMemo(
    () => AsyncResult.map(previewRequestResult, ({ preview }) => preview),
    [previewRequestResult],
  );

  const retryCatalog = useCallback(() => {
    if (!enabled) return;
    setCatalogSnapshot(undefined);
    requestPreview(Atom.Interrupt);
    requestCatalog(Atom.Interrupt);
    setSession((current) => ({ ...current, id: newCatalogSessionId() }));
  }, [enabled, requestCatalog, requestPreview]);

  // The session and target identity drive catalog refreshes. Module choices only affect previews.
  const makeCatalogRequest = useEffectEvent(
    (sessionId: number, targetIdentityKey: string): CatalogAtomRequest => ({
      sessionId,
      sources: catalogSources,
      officialUrl: officialRegistryUrl(),
      targetIdentityKey,
      targets: targets.map(({ id, kind, name }) => ({
        id,
        owner: new TargetIdentity({ kind: TargetKind.make(kind), name }),
      })),
    }),
  );

  useEffect(() => {
    if (!enabled || !identitiesValid) return;

    requestCatalog(makeCatalogRequest(sessionId, targetIdentityKey));
  }, [enabled, identitiesValid, requestCatalog, sessionId, targetIdentityKey]);

  const reconcileCatalog = useEffectEvent(
    (result: typeof catalogRequestResult) => {
      if (result.waiting || !AsyncResult.isSuccess(result)) return;
      const { request, catalog: nextCatalog } = result.value;

      if (
        request.targetIdentityKey !== targetIdentityKey ||
        request.sessionId !== sessionId
      )
        return;

      const reconciliation = reconcileTargetsWithCatalog(targets, nextCatalog);

      const support = retainCatalogSupportSelections(
        values.supportSelections,
        nextCatalog,
      );

      const available = new Set(
        [
          ...nextCatalog.configuration.presets,
          ...nextCatalog.configuration.devenv,
        ].map(({ value }) => value),
      );

      for (const entry of nextCatalog.targetModules)
        if (entry.owner.kind === "workspace")
          for (const module of entry.modules) available.add(module.id);

      const removedWorkspaceModules = new Set(
        values.developerExperienceModules.filter((id) => !available.has(id)),
      );

      const restoringCatalogs =
        catalogsBeforeRemoval === values.config.catalogs
          ? undefined
          : catalogsBeforeRemoval;

      const message = compatibilityMessage({
        ...reconciliation,
        removedModules: [
          ...reconciliation.removedModules,
          ...support.removedModules,
          ...(restoringCatalogs ? removedWorkspaceModules : []),
        ],
      });

      batch(() => {
        if (reconciliation.targets !== targets)
          form.setFieldValue("targets", reconciliation.targets, {
            dontUpdateMeta: true,
          });

        if (support.selections !== values.supportSelections)
          form.setFieldValue("supportSelections", support.selections);

        if (removedWorkspaceModules.size > 0) {
          form.setFieldValue(
            "developerExperienceModules",
            values.developerExperienceModules.filter(
              (id) => !removedWorkspaceModules.has(id),
            ),
          );

          if (values.bindings)
            form.setFieldValue(
              "bindings",
              values.bindings.filter(
                (binding) =>
                  binding.owner.kind !== "workspace" ||
                  !removedWorkspaceModules.has(binding.moduleId),
              ),
            );
        }
      });

      const after = form.store.state.values;
      setCompatibilityNotice((current) => {
        // Pruning targets can refresh the same catalog. Keep the original undo.
        if (
          current?.removal?.sessionId === sessionId &&
          current.removal.catalogs === restoringCatalogs &&
          canUndoRemoval(current.removal, after)
        )
          return current;

        if (message === undefined) return undefined;

        return {
          message,
          removal:
            restoringCatalogs === undefined
              ? undefined
              : {
                  sessionId,
                  catalogs: restoringCatalogs,
                  before: values,
                  after,
                },
        };
      });
    },
  );

  useEffect(() => {
    if (!enabled) return;
    reconcileCatalog(catalogRequestResult);

    if (
      !catalogRequestResult.waiting &&
      AsyncResult.isSuccess(catalogRequestResult) &&
      catalogRequestResult.value.request.targetIdentityKey ===
        targetIdentityKey &&
      catalogRequestResult.value.request.sessionId === sessionId
    ) {
      setCatalogSnapshot(catalogRequestResult.value);
    }
  }, [catalogRequestResult, enabled, sessionId, targetIdentityKey]);

  useEffect(() => {
    if (!canPreview) {
      requestPreview(Atom.Interrupt);

      return;
    }

    requestPreview({
      sessionId,
      targetIdentityKey,
      input: toRecipePreviewInput(values, catalog),
    });
  }, [
    canPreview,
    catalog,
    requestPreview,
    sessionId,
    targetIdentityKey,
    values,
  ]);

  const removal = compatibilityNotice?.removal;

  const undoCatalogRemoval = useCallback(() => {
    if (
      removal?.sessionId !== sessionId ||
      removal.catalogs !== catalogsBeforeRemoval ||
      !canUndoRemoval(removal, form.store.state.values)
    )
      return;

    batch(() => {
      form.setFieldValue("config", (config) => ({
        ...config,
        catalogs: removal.catalogs,
      }));

      for (const field of reconciledFields) {
        if (removal.before[field] !== removal.after[field])
          form.setFieldValue(field, removal.before[field], {
            dontUpdateMeta: true,
          });
      }
    });
    setCompatibilityNotice(undefined);
  }, [catalogsBeforeRemoval, form, removal, sessionId]);

  const duplicateTargetNotice = duplicateTarget && catalog !== undefined;

  return {
    canPreview,
    catalog,
    catalogFailed,
    catalogOwnersByTargetId,
    catalogResult,
    compatibilityNotice: duplicateTargetNotice
      ? "Two selections refer to the same target. Rename or remove one before previewing."
      : compatibilityNotice?.message,
    undoCatalogRemoval:
      !duplicateTargetNotice &&
      removal?.sessionId === sessionId &&
      removal.catalogs === catalogsBeforeRemoval &&
      canUndoRemoval(removal, values)
        ? undoCatalogRemoval
        : undefined,
    previewResult,
    retryCatalog,
  };
};

export type RecipeBuilderWorkerModel = ReturnType<
  typeof useRecipeBuilderWorker
>;
