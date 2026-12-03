"use client";

import { useSelector } from "@tanstack/react-form";
import { useState } from "react";
import type { CatalogModule } from "../../workers/recipe-builder/domain";
import type { TargetInstance } from "./form";
import { modulesForTarget, projectDatabaseOptions } from "./module-choices";
import {
  useRecipeBuilderCatalog,
  useRecipeBuilderFormContext,
} from "./recipe-builder-context";
import { moduleRequiresCapability } from "./target-selector/state";

type Owner = Pick<TargetInstance, "kind" | "name">;

const moduleTitleList = new Intl.ListFormat("en", {
  style: "long",
  type: "conjunction",
});

export const useDatabaseOptions = (database: TargetInstance | undefined) => {
  const form = useRecipeBuilderFormContext();
  const { catalog, catalogOwnersByTargetId } = useRecipeBuilderCatalog();
  const { targets, config } = useSelector(form.store, (state) => state.values);
  const providers = database ? projectDatabaseOptions(catalog, database) : [];

  const databaseModules = database ? modulesForTarget(catalog, database) : [];

  const selectedModules = targets.flatMap((target) => {
    const owner = catalogOwnersByTargetId.get(target.id) ?? target;

    return modulesForTarget(catalog, owner)
      .filter(({ id }) => target.modules.includes(id))
      .map((module) => ({ target, owner, module }));
  });

  const impliedModuleKeys = new Set(
    selectedModules.flatMap(({ module }) =>
      module.implies.flatMap(({ targetKind, moduleId }) => {
        const matching = targets.filter(({ kind }) => kind === targetKind);

        return matching.length === 1 ? [`${matching[0]?.id}#${moduleId}`] : [];
      }),
    ),
  );

  const requiredBy = moduleTitleList.format([
    ...new Set(
      selectedModules.flatMap(({ target, owner, module }) =>
        !target.requirements?.some(
          ({ moduleId, addedModule }) => addedModule && moduleId === module.id,
        ) &&
        !impliedModuleKeys.has(`${target.id}#${module.id}`) &&
        providers.some((provider) =>
          moduleRequiresCapability(module, owner, provider, catalog),
        )
          ? [module.title]
          : [],
      ),
    ),
  ]);

  return {
    removalReason: requiredBy
      ? `Remove ${requiredBy} to remove the database.`
      : undefined,
    groups: [...Map.groupBy(providers, ({ capability }) => capability)].map(
      ([capability, options]) => {
        const attached = databaseModules.find(
          (module) =>
            database?.modules.includes(module.id) &&
            module.provides?.includes(capability),
        );

        const selected =
          attached?.id ??
          options.find(({ moduleId }) => database?.modules.includes(moduleId))
            ?.moduleId;

        return {
          capability,
          selected,
          choices: [
            ...(attached &&
            !options.some(({ moduleId }) => moduleId === attached.id)
              ? [{ value: attached.id, label: attached.title, disabled: false }]
              : []),
            ...options.map((provider) => ({
              value: provider.moduleId,
              label: provider.title,
              disabled: !provider.supportedRuntimes.includes(
                config.runtime._tag,
              ),
            })),
          ],
        };
      },
    ),
  };
};

export const useDatabaseTarget = (keyFor: (target: Owner) => string) => {
  const form = useRecipeBuilderFormContext();
  const { catalog, catalogOwnersByTargetId } = useRecipeBuilderCatalog();
  const { targets, config } = useSelector(form.store, (state) => state.values);

  const [pending, setPending] = useState<{
    target: TargetInstance;
    module: CatalogModule;
    owner: Owner;
    previous: TargetInstance | undefined;
    options: ReadonlySet<string>;
  }>();

  const providers = catalog?.configuration.databases ?? [];

  const available = providers.filter(({ supportedRuntimes }) =>
    supportedRuntimes.includes(config.runtime._tag),
  );

  const addableProvider = available.find(
    ({ target }) => !targets.some((entry) => keyFor(entry) === keyFor(target)),
  );

  const isDatabaseTarget = (target: TargetInstance) =>
    projectDatabaseOptions(catalog, target).length > 0;

  const clearDraft = (
    remaining: ReadonlyArray<TargetInstance>,
    request: NonNullable<typeof pending>,
  ) =>
    remaining.flatMap((target) => {
      if (keyFor(target) !== keyFor(request.owner)) return [target];

      if (!request.previous && !target.modules.length) return [];

      return [
        {
          ...target,
          requestedDatabaseCapability:
            request.previous?.requestedDatabaseCapability,
        },
      ];
    });

  return {
    isDatabaseTarget,
    canAdd: addableProvider !== undefined,
    add: () => addableProvider,
    acceptsDatabaseProvider: (target: TargetInstance, id: string) =>
      !pending ||
      keyFor(pending.owner) !== keyFor(target) ||
      pending.options.has(id),
    requestProvider: (target: TargetInstance, module: CatalogModule) => {
      if (target.modules.includes(module.id)) return;
      const requester = catalogOwnersByTargetId.get(target.id) ?? target;

      const choices = providers.filter((provider) =>
        moduleRequiresCapability(module, requester, provider, catalog),
      );

      const first = choices.find(
        ({ target: owner, capability, supportedRuntimes }) => {
          if (!supportedRuntimes.includes(config.runtime._tag)) return false;

          const selected = targets.find(
            (entry) => keyFor(entry) === keyFor(owner),
          );

          if (!selected) return true;
          const spec = catalogOwnersByTargetId.get(selected.id) ?? selected;

          return !modulesForTarget(catalog, spec).some(
            ({ id, provides }) =>
              selected.modules.includes(id) && provides?.includes(capability),
          );
        },
      );

      if (!first) return;

      const sameOwner =
        pending && keyFor(pending.owner) === keyFor(first.target);

      if (pending && !sameOwner)
        form.setFieldValue("targets", (current) =>
          clearDraft(current, pending),
        );
      setPending({
        target,
        module,
        owner: first.target,
        previous: sameOwner
          ? pending.previous
          : targets.find((entry) => keyFor(entry) === keyFor(first.target)),
        options: new Set(
          choices
            .filter(
              ({ target, capability }) =>
                keyFor(target) === keyFor(first.target) &&
                capability === first.capability,
            )
            .map(({ moduleId }) => moduleId),
        ),
      });

      return first;
    },
    complete: (owner: Owner) => {
      if (!pending || keyFor(pending.owner) !== keyFor(owner)) return;
      setPending(undefined);

      return pending;
    },
    cancelRemoved: (remaining: ReadonlyArray<TargetInstance>) => {
      if (!pending) return remaining;

      if (!remaining.some(({ id }) => id === pending.target.id)) {
        setPending(undefined);

        return clearDraft(remaining, pending);
      }

      if (!remaining.some((target) => keyFor(target) === keyFor(pending.owner)))
        setPending(undefined);

      return remaining;
    },
  };
};
