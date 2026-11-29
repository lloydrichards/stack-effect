import { TargetIdentity } from "@repo/domain/Catalog";
import { useSelector } from "@tanstack/react-form";
import { Result, Schema, SchemaIssue } from "effect";
import { LockKeyhole, Square, SquareX, Trash2 } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { Button } from "~/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import {
  CatalogModule,
  RecipeBuilderCatalog,
} from "../../../workers/recipe-builder/domain";
import type {
  SupportConfiguration,
  SupportSelection,
  TargetInstance,
} from "../form";
import { KebabTargetName, ownerKey, resolvedOwnerKey } from "../form";
import { usePresetTargets } from "../preset-targets";
import { useRecipeBuilderFormContext } from "../recipe-builder-context";
import { ModuleBranch } from "./module-branch";
import {
  buildModuleRelationshipNodes,
  dependencySourceNames,
  moduleRequiresCapability,
  publicRootModules,
} from "./state";
import type { useTargetEditor } from "./use-target-editor";

type TargetConfigurationProps = {
  readonly catalog: RecipeBuilderCatalog | undefined;
  readonly catalogFailed: boolean;
  readonly cafeWorker: TargetInstance | undefined;
  readonly cafeCollisionFor: ReturnType<
    typeof useTargetEditor
  >["cafeCollisionFor"];
  readonly nameError: string | undefined;
  readonly onOpenTargetSettings: (id: string) => void;
  readonly showSettings: boolean;
  readonly catalogOwner: TargetIdentity | undefined;
  readonly onRenameCafeApp: ((name: string) => void) | undefined;
  readonly onRemoveTarget: (id: string) => void;
  readonly onToggleModule: (module: CatalogModule) => void;
  readonly onToggleSupportModule: (
    configuration: SupportConfiguration,
    moduleId: string,
  ) => void;
  readonly requiredModules: ReadonlyArray<string> | undefined;
  readonly supportSelections: ReadonlyArray<SupportSelection>;
  readonly target: TargetInstance;
  readonly targetIndex: number;
  readonly targets: ReadonlyArray<TargetInstance>;
};

const modulesFromPresets = (
  presets: ReturnType<typeof usePresetTargets>,
  target: TargetInstance,
  catalog: RecipeBuilderCatalog | undefined,
) => {
  const defaultName = catalog?.targets.find(
    ({ kind }) => kind === target.kind,
  )?.defaultName;
  const key = resolvedOwnerKey(target, defaultName);
  return presets.flatMap(({ targets }) =>
    targets
      .filter(({ identity }) => resolvedOwnerKey(identity, defaultName) === key)
      .flatMap(({ modules }) => modules.map(({ id }) => id)),
  );
};

const targetNameCopy = (
  catalog: RecipeBuilderCatalog | undefined,
  kind: string,
) => {
  if (kind === "package")
    return { description: "Use / for nested folders, such as sdk/web." };
  const definition = catalog?.targets.find((target) => target.kind === kind);
  if (definition?.defaultName === undefined)
    return { description: "Enter a target name, such as admin or sdk/web." };
  const path = new TargetIdentity({ kind: definition.kind, name: "" }).toPath(
    definition.defaultName,
  );
  return {
    placeholder: "Default",
    description: `Leave blank to use ${path}. Enter a name such as admin or sdk/web to choose a different directory.`,
  };
};

const decodeTargetName = Schema.decodeUnknownResult(KebabTargetName);
const formatTargetNameIssues = SchemaIssue.makeFormatterStandardSchemaV1();

const cafeNameErrors = (
  target: TargetInstance,
  targets: ReadonlyArray<TargetInstance>,
  defaultName: string | undefined,
) => {
  const decoded = decodeTargetName(target.name);
  if (Result.isFailure(decoded))
    return formatTargetNameIssues(decoded.failure.issue).issues;
  return targets.some(
    (other) =>
      other.id !== target.id &&
      resolvedOwnerKey(other, defaultName) ===
        resolvedOwnerKey(target, defaultName),
  )
    ? [{ message: "Target names must be unique within a target kind." }]
    : [];
};

const TargetSettings = ({
  catalog,
  nameError,
  onRemoveTarget,
  onRenameCafeApp,
  showSettings,
  target,
  targetIndex,
  targets,
}: Pick<
  TargetConfigurationProps,
  | "catalog"
  | "nameError"
  | "onRemoveTarget"
  | "onRenameCafeApp"
  | "showSettings"
  | "target"
  | "targetIndex"
  | "targets"
>) => {
  const form = useRecipeBuilderFormContext();
  const details = useRef<HTMLDetailsElement>(null);
  useLayoutEffect(() => {
    if (!showSettings || !details.current) return;
    details.current.open = true;
    details.current.querySelector("input")?.focus();
  }, [showSettings]);
  if (!onRenameCafeApp && targetIndex < 0) return null;
  const targetNameDescriptionId = `target-name-description-${target.id}`;
  const nameLocked = (target.requirements?.length ?? 0) > 0;
  const nameCopy = targetNameCopy(catalog, target.kind);
  const targetNameDescription = nameLocked
    ? `Set by ${dependencySourceNames(target, targets).join(", ")}.`
    : nameCopy.description;
  const defaultName = catalog?.targets.find(
    ({ kind }) => kind === target.kind,
  )?.defaultName;
  const cafeErrors = onRenameCafeApp
    ? [
        ...cafeNameErrors(target, form.state.values.targets, defaultName),
        ...(nameError ? [{ message: nameError }] : []),
      ]
    : [];
  const cafeNameField = onRenameCafeApp && (
    <Field data-invalid={cafeErrors.length > 0}>
      <FieldLabel htmlFor={`target-name-${target.id}`}>Target name</FieldLabel>
      <Input
        id={`target-name-${target.id}`}
        value={target.name}
        placeholder={nameCopy.placeholder}
        disabled={nameLocked}
        spellCheck={false}
        onChange={(event) => onRenameCafeApp(event.target.value)}
        aria-describedby={
          cafeErrors.length > 0
            ? `${targetNameDescriptionId} ${targetNameDescriptionId}-error`
            : targetNameDescriptionId
        }
        aria-invalid={cafeErrors.length > 0}
      />
      <FieldDescription id={targetNameDescriptionId}>
        {targetNameDescription}
      </FieldDescription>
      <FieldError id={`${targetNameDescriptionId}-error`} errors={cafeErrors} />
    </Field>
  );
  const nameField = (
    <FieldGroup>
      <form.Field
        name={`targets[${targetIndex}].name`}
        children={(field) => {
          const isInvalid =
            field.state.meta.isTouched && !field.state.meta.isValid;
          return (
            <Field
              data-invalid={isInvalid}
              data-disabled={nameLocked || undefined}
            >
              <FieldLabel htmlFor={`target-name-${target.id}`}>
                Target name
              </FieldLabel>
              <Input
                id={`target-name-${target.id}`}
                name={field.name}
                value={field.state.value}
                placeholder={nameCopy.placeholder}
                disabled={nameLocked}
                spellCheck={false}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.target.value)}
                aria-describedby={targetNameDescriptionId}
                aria-invalid={isInvalid}
              />
              <FieldDescription id={targetNameDescriptionId}>
                {targetNameDescription}
              </FieldDescription>
              {isInvalid && <FieldError errors={field.state.meta.errors} />}
            </Field>
          );
        }}
      />
    </FieldGroup>
  );
  const removeButton = (
    <div className="mt-3 flex justify-end">
      <Button
        size="sm"
        variant="ghost"
        className="text-muted-foreground hover:text-destructive"
        aria-label={
          target.requirements?.length
            ? `Remove ${target.name} and dependent selections`
            : `Remove ${target.name}`
        }
        onClick={() => onRemoveTarget(target.id)}
      >
        <Trash2 data-icon="inline-start" />
        Remove target
      </Button>
    </div>
  );
  return (
    <details ref={details} className="mt-3 border-t pt-2">
      <summary className="w-fit cursor-pointer py-2 text-xs font-medium text-muted-foreground">
        Target settings
      </summary>
      {cafeNameField ?? nameField}
      {targetIndex >= 0 && removeButton}
    </details>
  );
};

const TargetConfiguration = ({
  catalog,
  catalogFailed,
  cafeWorker,
  cafeCollisionFor,
  nameError,
  catalogOwner,
  onOpenTargetSettings,
  showSettings,
  onRemoveTarget,
  onRenameCafeApp,
  onToggleModule,
  onToggleSupportModule,
  requiredModules,
  supportSelections,
  target,
  targetIndex,
  targets,
}: TargetConfigurationProps) => {
  const form = useRecipeBuilderFormContext();
  const runtime = useSelector(
    form.store,
    (state) => state.values.config.runtime._tag,
  );
  const database = useSelector(form.store, (state) => state.values.database);
  const modules =
    catalog?.targetModules.find(
      (entry) => ownerKey(entry.owner) === ownerKey(catalogOwner ?? target),
    )?.modules ?? [];
  const presetTargets = usePresetTargets();
  const presetModules = modulesFromPresets(presetTargets, target, catalog);
  const roots = publicRootModules(modules);
  // Existing shared-package recipes can still remove their publishing module.
  const legacyPublishing = modules.find(
    ({ id, visibility }) =>
      id === "package-library" &&
      visibility === "internal" &&
      target.modules.includes(id),
  );
  if (legacyPublishing) roots.push(legacyPublishing);
  const isDatabaseTarget =
    target.kind === "package-db" &&
    (target.name === "db" || target.name === "");
  const requiredModuleIds = new Set([
    ...presetModules,
    ...(isDatabaseTarget && database !== "none"
      ? [`package-db-${database}`]
      : []),
    ...(requiredModules ?? []),
    ...(target.requirements?.map((requirement) => requirement.moduleId) ?? []),
    ...(catalog?.targets.find((definition) => definition.kind === target.kind)
      ?.requiredModules ?? []),
  ]);
  const moduleOwner = catalogOwner ?? {
    kind: target.kind,
    name: target.name,
  };
  const getDisabledReason = (module: CatalogModule) => {
    if (
      isDatabaseTarget &&
      (module.id === "package-db-sqlite" ||
        module.id === "package-db-postgres") &&
      module.id !== `package-db-${database}`
    ) {
      return "Choose the SQL provider in Project setup.";
    }
    if (
      module.supportedRuntimes &&
      !module.supportedRuntimes.includes(runtime)
    ) {
      return `Supported runtimes: ${module.supportedRuntimes.join(", ")}.`;
    }
    const conflict = modules.find(
      ({ id, conflictsWith }) =>
        requiredModuleIds.has(id) &&
        (module.conflictsWith?.includes(id) ||
          conflictsWith?.includes(module.id)),
    );
    if (conflict) return `Conflicts with ${conflict.title}.`;
    if (
      database === "none" &&
      moduleRequiresCapability(module, moduleOwner, "db-sql", catalog)
    )
      return "Select a database to enable this module.";
    return undefined;
  };
  return (
    <section className="pt-1">
      {roots.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">
          No optional modules for this target.
        </p>
      ) : (
        <FieldSet className="gap-1" disabled={catalogFailed}>
          <FieldLegend
            variant="label"
            className="flex w-full flex-wrap items-center justify-between gap-2"
          >
            Modules
            <span className="flex items-center gap-3 text-xs font-normal text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <LockKeyhole aria-hidden="true" className="size-3" />
                Included automatically
              </span>
              <span className="inline-flex items-center gap-1">
                <Square aria-hidden="true" className="size-3" />
                Optional
              </span>
              <span className="inline-flex items-center gap-1">
                <SquareX aria-hidden="true" className="size-3" />
                Blocked
              </span>
            </span>
          </FieldLegend>
          <FieldGroup
            data-slot="checkbox-group"
            className="divide-y border-y data-[slot=checkbox-group]:gap-0"
          >
            {roots.map((module) => (
              <div key={module.id} className="px-2">
                <ModuleBranch
                  module={module}
                  modules={modules}
                  disabled={catalogFailed}
                  getDisabledReason={getDisabledReason}
                  selected={target.modules}
                  onToggleModule={onToggleModule}
                  onToggleSupportModule={onToggleSupportModule}
                  relationships={
                    target.modules.includes(module.id) ||
                    requiredModuleIds.has(module.id)
                      ? buildModuleRelationshipNodes(
                          module,
                          moduleOwner,
                          catalog,
                        )
                      : []
                  }
                  supportSelections={supportSelections}
                  {...(requiredModuleIds.has(module.id)
                    ? { requirement: "required" as const }
                    : {})}
                />
                {cafeWorker &&
                  target.modules.includes(module.id) &&
                  cafeCollisionFor(module) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="link"
                      className="mb-1 h-auto px-0 py-1"
                      onClick={() => onOpenTargetSettings(cafeWorker.id)}
                    >
                      Rename CAFE Worker
                    </Button>
                  )}
              </div>
            ))}
          </FieldGroup>
        </FieldSet>
      )}

      <TargetSettings
        catalog={catalog}
        nameError={nameError}
        onRemoveTarget={onRemoveTarget}
        onRenameCafeApp={onRenameCafeApp}
        showSettings={showSettings}
        target={target}
        targetIndex={targetIndex}
        targets={targets}
      />
    </section>
  );
};

export const ActiveTargetConfiguration = ({
  editor,
}: {
  editor: ReturnType<typeof useTargetEditor>;
}) => {
  const target = editor.activeTarget;
  if (!target) return null;
  return (
    <TargetConfiguration
      key={target.id}
      catalog={editor.catalog}
      catalogFailed={editor.catalogFailed}
      cafeWorker={editor.cafeWorker}
      cafeCollisionFor={editor.cafeCollisionFor}
      nameError={editor.nameErrorFor(target)}
      onOpenTargetSettings={editor.openTargetSettings}
      showSettings={editor.showActiveTargetSettings}
      catalogOwner={editor.catalogOwnersByTargetId.get(target.id)}
      onRemoveTarget={editor.removeTarget}
      onRenameCafeApp={
        editor.isCafeApp(target)
          ? (name) => editor.renameCafeApp(target, name)
          : undefined
      }
      onToggleModule={editor.toggleModule}
      onToggleSupportModule={editor.toggleSupportModule}
      requiredModules={editor.activeRequiredModules}
      supportSelections={editor.supportSelections}
      target={target}
      targetIndex={editor.activeTargetIndex}
      targets={editor.targets}
    />
  );
};
