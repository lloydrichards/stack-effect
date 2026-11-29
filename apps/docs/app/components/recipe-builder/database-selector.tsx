"use client";

import { useSelector } from "@tanstack/react-form";
import { DisclosurePanel } from "~/components/molecules/disclosure-panel";
import { Field, FieldDescription, FieldLabel } from "~/components/ui/field";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { resolvedOwnerKey } from "./form";
import {
  useRecipeBuilderCatalog,
  useRecipeBuilderFormContext,
} from "./recipe-builder-context";
import { moduleRequiresCapability } from "./target-selector/state";

const moduleTitleList = new Intl.ListFormat("en", {
  style: "long",
  type: "conjunction",
});

export const DatabaseSelector = () => {
  const form = useRecipeBuilderFormContext();
  const { catalog, catalogOwnersByTargetId } = useRecipeBuilderCatalog();
  const targets = useSelector(form.store, (state) => state.values.targets);
  const databaseTarget = useSelector(
    form.store,
    (state) => state.values.databaseTarget,
  );
  const runtime = useSelector(
    form.store,
    (state) => state.values.config.runtime._tag,
  );
  const providers = catalog?.configuration.databases ?? [];
  const selected = providers.find(({ moduleId }) =>
    databaseTarget?.modules.includes(moduleId),
  );
  const selectedValue = selected?.moduleId ?? "none";
  const keyFor = (target: (typeof providers)[number]["target"]) =>
    resolvedOwnerKey(
      target,
      catalog?.targets.find(({ kind }) => kind === target.kind)?.defaultName,
    );
  const selectedModules = targets.flatMap((target) => {
    const owner = catalogOwnersByTargetId.get(target.id) ?? target;
    const modules = catalog?.targetModules.find(
      (entry) =>
        entry.owner.kind === owner.kind && entry.owner.name === owner.name,
    )?.modules;

    return target.modules.flatMap((moduleId) => {
      const module = modules?.find(({ id }) => id === moduleId);
      return module === undefined ? [] : [{ target, owner, module }];
    });
  });
  const impliedModuleKeys = new Set(
    selectedModules.flatMap(({ module }) =>
      module.implies.flatMap(({ targetKind, moduleId }) => {
        const matchingTargets = targets.filter(
          ({ kind }) => kind === targetKind,
        );
        return matchingTargets.length === 1
          ? [`${matchingTargets[0]?.id}#${moduleId}`]
          : [];
      }),
    ),
  );
  const databaseRequirementTitles = Array.from(
    new Set(
      selectedModules.flatMap(({ target, owner, module }) => {
        const dependencyAddedModuleIds = new Set(
          target.requirements
            ?.filter(({ addedModule }) => addedModule)
            .map(({ moduleId }) => moduleId),
        );
        return !dependencyAddedModuleIds.has(module.id) &&
          !impliedModuleKeys.has(`${target.id}#${module.id}`) &&
          providers.some((provider) =>
            moduleRequiresCapability(module, owner, provider, catalog),
          )
          ? [module.title]
          : [];
      }),
    ),
  );
  const databaseRequired = databaseRequirementTitles.length > 0;
  const databaseRequirementMessage = databaseRequired
    ? `Remove ${moduleTitleList.format(databaseRequirementTitles)} to choose None.`
    : "Database-backed modules become available after you select a database.";
  const choices = [
    { value: "none", label: "None", disabled: databaseRequired },
    ...providers.map((provider) => ({
      value: provider.moduleId,
      label: provider.title,
      disabled:
        !provider.supportedRuntimes.includes(runtime) ||
        (databaseRequired &&
          selected !== undefined &&
          (provider.capability !== selected.capability ||
            keyFor(provider.target) !== keyFor(selected.target))),
    })),
  ];
  const selectedLabel = choices.find(
    ({ value }) => value === selectedValue,
  )?.label;

  if (providers.length === 0) return null;

  return (
    <DisclosurePanel
      title="Database"
      description="Choose the provider shared by database-backed features."
      headingLevel="h3"
      meta={
        <span className="font-mono text-xs text-muted-foreground">
          {selectedLabel}
        </span>
      }
    >
      <div className="p-4 md:p-5">
        <Field>
          <FieldLabel id="database-provider-label">
            Database provider
          </FieldLabel>
          <ToggleGroup
            aria-labelledby="database-provider-label"
            value={[selectedValue]}
            variant="outline"
            className="flex w-full flex-wrap"
            onValueChange={(values) => {
              if (!values[0]) return;
              const provider = providers.find(
                ({ moduleId }) => moduleId === values[0],
              );
              form.setFieldValue(
                "databaseTarget",
                provider
                  ? { target: provider.target, modules: [provider.moduleId] }
                  : undefined,
              );
            }}
          >
            {choices.map((choice) => (
              <ToggleGroupItem
                key={choice.value}
                value={choice.value}
                className="flex-1"
                disabled={choice.disabled}
              >
                {choice.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <FieldDescription>{databaseRequirementMessage}</FieldDescription>
        </Field>
      </div>
    </DisclosurePanel>
  );
};
