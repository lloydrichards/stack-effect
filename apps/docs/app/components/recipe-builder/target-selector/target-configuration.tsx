import { defaultSupportedRuntimes, TargetIdentity } from "@repo/domain/Catalog";
import { useSelector } from "@tanstack/react-form";
import { Result, Schema, SchemaIssue } from "effect";
import { LockKeyhole, Square, SquareX, Trash2 } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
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
import { useDatabaseOptions } from "../database-selector";
import type {
  SupportConfiguration,
  SupportSelection,
  TargetInstance,
} from "../form";
import { KebabTargetName, resolvedOwnerKey } from "../form";
import { mcpServerAssignment, mcpUiRelationship } from "../mcp-ui-selection";
import {
  moduleChoiceGroups,
  needsDatabaseProvider,
  modulesDependingOn,
  modulesForTarget,
  sharesCapability,
} from "../module-choices";
import { usePresetTargets } from "../preset-targets";
import { ProviderChoices } from "../provider-choices";
import { useRecipeBuilderFormContext } from "../recipe-builder-context";
import { ModuleBranch } from "./module-branch";
import {
  buildModuleRelationshipNodes,
  dependencySourceNames,
  publicRootModules,
} from "./state";
import type { useTargetEditor } from "./use-target-editor";

type TargetConfigurationProps = {
  readonly catalog: RecipeBuilderCatalog | undefined;
  readonly database?: ReturnType<typeof useDatabaseOptions> & {
    readonly onSelect: (id: string) => void;
  };
  readonly catalogFailed: boolean;
  readonly nameError: string | undefined;
  readonly showSettings: boolean;
  readonly catalogOwner: TargetIdentity | undefined;
  readonly onRenameTargetBindings: (previous: string, name: string) => void;
  readonly onRenamePresetTarget: ((name: string) => void) | undefined;
  readonly onRemoveTarget: (id: string) => void;
  readonly onSelectModuleChoice: (
    choice: CatalogModule | undefined,
    removals: ReadonlySet<string>,
  ) => void;
  readonly serverOptions: React.ReactNode;
  readonly providerOptions: React.ReactNode;
  readonly providerCapability: string | undefined;
  readonly onToggleModule: (module: CatalogModule) => void;
  readonly onToggleSupportModule: (
    configuration: SupportConfiguration,
    moduleId: string,
  ) => void;
  readonly foreignRequirements: ReturnType<
    typeof useTargetEditor
  >["activeForeignRequirements"];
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
    definition.placement,
  );
  return {
    placeholder: "Default",
    description: `Leave blank to use ${path}. Enter a name such as admin or sdk/web to choose a different directory.`,
  };
};

const decodeTargetName = Schema.decodeUnknownResult(KebabTargetName);
const formatTargetNameIssues = SchemaIssue.makeFormatterStandardSchemaV1();

const presetNameErrors = (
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

const TargetRemoval = ({
  target,
  name,
  reason,
  remove,
}: {
  target: TargetInstance;
  name: string;
  reason: string | undefined;
  remove: (id: string) => void;
}) => (
  <div className="mt-3 flex justify-end">
    <Button
      size="sm"
      variant="ghost"
      className="text-muted-foreground hover:text-destructive"
      aria-label={
        target.requirements?.length
          ? `Remove ${name} and dependent selections`
          : `Remove ${name}`
      }
      disabled={reason !== undefined}
      aria-describedby={reason && "database-removal-reason"}
      onClick={() => remove(target.id)}
    >
      <Trash2 data-icon="inline-start" />
      Remove target
    </Button>
  </div>
);

type TargetSettingsProps = Pick<
  TargetConfigurationProps,
  | "catalog"
  | "database"
  | "nameError"
  | "onRemoveTarget"
  | "onRenamePresetTarget"
  | "onRenameTargetBindings"
  | "showSettings"
  | "target"
  | "targetIndex"
  | "targets"
>;

const TargetNameSettings = ({
  catalog,
  nameError,
  onRenamePresetTarget,
  onRenameTargetBindings,
  target,
  targetIndex,
  targets,
}: TargetSettingsProps) => {
  const form = useRecipeBuilderFormContext();
  const nameBeforeEditing = useRef(target.name);
  const [draftName, setDraftName] = useState<string>();
  const targetNameDescriptionId = `target-name-description-${target.id}`;
  const nameLocked = (target.requirements?.length ?? 0) > 0;
  const nameCopy = targetNameCopy(catalog, target.kind);
  const targetNameDescription = nameLocked
    ? `Set by ${dependencySourceNames(target, targets).join(", ")}.`
    : nameCopy.description;
  const defaultName = catalog?.targets.find(
    ({ kind }) => kind === target.kind,
  )?.defaultName;
  const presetErrors = onRenamePresetTarget
    ? [
        ...presetNameErrors(
          { ...target, name: draftName ?? target.name },
          form.state.values.targets,
          defaultName,
        ),
        ...(nameError ? [{ message: nameError }] : []),
      ]
    : [];
  const presetNameField = onRenamePresetTarget && (
    <Field data-invalid={presetErrors.length > 0}>
      <FieldLabel htmlFor={`target-name-${target.id}`}>Target name</FieldLabel>
      <Input
        id={`target-name-${target.id}`}
        value={draftName ?? target.name}
        placeholder={nameCopy.placeholder}
        disabled={nameLocked}
        spellCheck={false}
        onChange={(event) => {
          const name = event.target.value;
          const errors = presetNameErrors(
            { ...target, name },
            form.state.values.targets,
            defaultName,
          );
          setDraftName(errors.length ? name : undefined);
          if (errors.length === 0) onRenamePresetTarget(name);
        }}
        aria-describedby={
          presetErrors.length > 0
            ? `${targetNameDescriptionId} ${targetNameDescriptionId}-error`
            : targetNameDescriptionId
        }
        aria-invalid={presetErrors.length > 0}
      />
      <FieldDescription id={targetNameDescriptionId}>
        {targetNameDescription}
      </FieldDescription>
      <FieldError
        id={`${targetNameDescriptionId}-error`}
        errors={presetErrors}
      />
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
                onFocus={() => {
                  nameBeforeEditing.current = field.state.value;
                }}
                onBlur={() => {
                  field.handleBlur();
                  onRenameTargetBindings(
                    nameBeforeEditing.current,
                    field.state.value,
                  );
                }}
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

  return presetNameField ?? nameField;
};

const TargetSettings = (props: TargetSettingsProps) => {
  const {
    catalog,
    database,
    onRemoveTarget,
    onRenamePresetTarget,
    showSettings,
    target,
    targetIndex,
  } = props;
  const details = useRef<HTMLDetailsElement>(null);
  useLayoutEffect(() => {
    if (!showSettings || !details.current) return;
    details.current.open = true;
    details.current.querySelector("input")?.focus();
  }, [showSettings]);
  if (!database && !onRenamePresetTarget && targetIndex < 0) return null;
  const defaultName = catalog?.targets.find(
    ({ kind }) => kind === target.kind,
  )?.defaultName;
  return (
    <details ref={details} className="mt-3 border-t pt-2">
      <summary className="w-fit cursor-pointer py-2 text-xs font-medium text-muted-foreground">
        Target settings
      </summary>
      {!database && <TargetNameSettings {...props} />}
      {(database || targetIndex >= 0) && (
        <TargetRemoval
          target={target}
          name={target.name || defaultName || target.kind}
          reason={database?.removalReason}
          remove={onRemoveTarget}
        />
      )}
    </details>
  );
};

const choiceLabel = (capability: string) => {
  const title = capability.replaceAll("-", " ");
  return title.charAt(0).toUpperCase() + title.slice(1);
};

const modulesConflict = (left: CatalogModule, right: CatalogModule) =>
  left.id !== right.id &&
  (left.conflictsWith?.includes(right.id) ||
    right.conflictsWith?.includes(left.id) ||
    sharesCapability(left, right));

const ExclusiveModuleChoices = ({
  group: { choices, selected, required },
  label,
  removalsFor,
  fixedIds,
  attached,
  supported,
  onSelect,
}: {
  group: ReturnType<typeof moduleChoiceGroups>[number];
  label: string;
  removalsFor: (choice?: CatalogModule) => ReadonlySet<string>;
  fixedIds: ReadonlySet<string>;
  attached: ReadonlyArray<CatalogModule>;
  supported: (module: CatalogModule) => boolean;
  onSelect: TargetConfigurationProps["onSelectModuleChoice"];
}) => {
  const locked = (removals: ReadonlySet<string>) =>
    [...fixedIds].some((id) => removals.has(id));
  const options = choices.map((choice) => {
    const removals = removalsFor(choice);
    return {
      value: choice.id,
      label: choice.title,
      disabled:
        choice.id !== selected?.id &&
        (locked(removals) ||
          removals.has(choice.id) ||
          !supported(choice) ||
          attached.some(
            (module) =>
              !removals.has(module.id) && modulesConflict(choice, module),
          )),
    };
  });
  return (
    <ProviderChoices
      label={label}
      value={selected?.id ?? (required ? undefined : "")}
      choices={[
        ...(!required
          ? [{ value: "", label: "None", disabled: locked(removalsFor()) }]
          : []),
        ...options,
      ]}
      onSelect={(id) => {
        const choice = choices.find((candidate) => candidate.id === id);
        onSelect(choice, removalsFor(choice));
      }}
    />
  );
};

const TargetModuleList = ({
  roots,
  modules,
  catalogFailed,
  attached,
  supported,
  catalog,
  moduleOwner,
  requiredModuleIds,
  target,
  supportSelections,
  onToggleModule,
  onToggleSupportModule,
}: Pick<
  TargetConfigurationProps,
  | "catalog"
  | "catalogFailed"
  | "target"
  | "supportSelections"
  | "onToggleModule"
  | "onToggleSupportModule"
> & {
  roots: ReadonlyArray<CatalogModule>;
  modules: ReadonlyArray<CatalogModule>;
  attached: ReadonlyArray<CatalogModule>;
  supported: (module: CatalogModule) => boolean;
  moduleOwner: Pick<TargetInstance, "kind" | "name">;
  requiredModuleIds: ReadonlySet<string>;
}) => {
  const getDisabledReason = (module: CatalogModule) => {
    if (!supported(module))
      return {
        reason: `Supported runtimes: ${module.supportedRuntimes?.join(", ")}.`,
      };
    const conflict = attached.find((selected) =>
      modulesConflict(module, selected),
    );
    return conflict
      ? { reason: `Conflicts with ${conflict.title}.`, conflict: true }
      : undefined;
  };
  return roots.length === 0 ? (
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
            Conflicts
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
                  ? buildModuleRelationshipNodes(module, moduleOwner, catalog)
                  : []
              }
              supportSelections={supportSelections}
              {...(requiredModuleIds.has(module.id)
                ? { requirement: "required" as const }
                : {})}
            />
          </div>
        ))}
      </FieldGroup>
    </FieldSet>
  );
};

const optionalModuleRoots = (
  modules: ReadonlyArray<CatalogModule>,
  target: TargetInstance,
  groups: ReturnType<typeof moduleChoiceGroups>,
  databaseIds: ReadonlySet<string>,
  defaultName: string | undefined,
) => {
  const choiceIds = new Set([
    ...databaseIds,
    ...groups.flatMap(({ choices }) => choices.map(({ id }) => id)),
  ]);
  const unavailable = modulesDependingOn(
    modules,
    new Set(
      groups.flatMap(({ choices, selected }) =>
        selected
          ? choices.filter(({ id }) => id !== selected.id).map(({ id }) => id)
          : [],
      ),
    ),
    target,
    defaultName,
  );
  const roots = publicRootModules(modules).filter(
    ({ id }) => !choiceIds.has(id) && !unavailable.has(id),
  );
  // Existing shared-package recipes can still remove their publishing module.
  const legacyPublishing = modules.find(
    ({ id, visibility }) =>
      id === "package-library" &&
      visibility === "internal" &&
      target.modules.includes(id),
  );
  if (legacyPublishing) roots.push(legacyPublishing);
  return roots;
};

const TargetProviderControls = ({
  database,
  groups,
  catalog,
  target,
  defaultName,
  modules,
  fixedModuleIds,
  attached,
  supported,
  providerCapability,
  providerOptions,
  serverOptions,
  onSelectModuleChoice,
}: Pick<
  TargetConfigurationProps,
  | "catalog"
  | "target"
  | "providerCapability"
  | "providerOptions"
  | "serverOptions"
  | "onSelectModuleChoice"
> & {
  database: TargetConfigurationProps["database"];
  groups: ReturnType<typeof moduleChoiceGroups>;
  defaultName: string | undefined;
  modules: ReadonlyArray<CatalogModule>;
  fixedModuleIds: ReadonlySet<string>;
  attached: ReadonlyArray<CatalogModule>;
  supported: (module: CatalogModule) => boolean;
}) => {
  if (!database && !groups.length && !serverOptions && !providerOptions)
    return null;
  const framework = mcpUiRelationship(catalog, target)
    ? groups.find(({ required }) => required)
    : undefined;
  const removalsFor = (
    previous: CatalogModule | undefined,
    choice: CatalogModule | undefined,
    reset = false,
  ) => {
    const changed = reset
      ? target.modules.filter((id) => !fixedModuleIds.has(id))
      : attached
          .filter((module) => choice && sharesCapability(choice, module))
          .map(({ id }) => id);
    if (previous && previous.id !== choice?.id) changed.push(previous.id);
    return modulesDependingOn(modules, new Set(changed), target, defaultName);
  };
  return (
    <div className="space-y-3 pb-3">
      {database?.groups
        .filter(({ capability }) => capability !== providerCapability)
        .map(({ capability, choices, selected }) => (
          <ProviderChoices
            key={capability}
            label={
              database.groups.length === 1
                ? "Database provider"
                : choiceLabel(capability)
            }
            choices={choices.map((option) => {
              const choice = modules.find(({ id }) => id === option.value);
              const previous = modules.find(({ id }) => id === selected);
              const changed = removalsFor(previous, choice);
              return {
                ...option,
                disabled:
                  option.disabled ||
                  (selected !== option.value &&
                    ([...fixedModuleIds].some((id) => changed.has(id)) ||
                      changed.has(option.value) ||
                      (choice &&
                        attached.some(
                          (module) =>
                            !changed.has(module.id) &&
                            modulesConflict(choice, module),
                        )))) === true,
              };
            })}
            value={selected}
            onSelect={database.onSelect}
          />
        ))}
      {providerOptions}
      {groups
        .filter(({ capability }) => capability !== providerCapability)
        .map((group) => (
          <ExclusiveModuleChoices
            key={group.capability}
            group={group}
            label={
              group === framework ? "Framework" : choiceLabel(group.capability)
            }
            removalsFor={(choice) =>
              removalsFor(group.selected, choice, group === framework)
            }
            fixedIds={fixedModuleIds}
            attached={attached}
            supported={supported}
            onSelect={onSelectModuleChoice}
          />
        ))}
      {database?.removalReason && (
        <FieldDescription id="database-removal-reason">
          {database.removalReason}
        </FieldDescription>
      )}
      {serverOptions}
    </div>
  );
};

const TargetConfiguration = ({
  catalog,
  database,
  catalogFailed,
  nameError,
  catalogOwner,
  showSettings,
  onRemoveTarget,
  onRenamePresetTarget,
  onRenameTargetBindings,
  onSelectModuleChoice,
  serverOptions,
  providerOptions,
  providerCapability,
  onToggleModule,
  onToggleSupportModule,
  foreignRequirements,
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
  const owner = catalogOwner ?? target;
  const modules = modulesForTarget(catalog, owner);
  const presetTargets = usePresetTargets();
  const presetModules = modulesFromPresets(presetTargets, target, catalog);
  const databaseIds = new Set(
    database?.groups.flatMap(({ choices }) =>
      choices.map(({ value }) => value),
    ),
  );
  const groups = moduleChoiceGroups(
    catalog,
    { ...target, modules: [...target.modules, ...(requiredModules ?? [])] },
    owner,
    databaseIds,
  ).map((group) => ({
    ...group,
    required:
      group.required ||
      foreignRequirements?.capabilities.has(group.capability) === true,
  }));
  const targetDefinition = catalog?.targets.find(
    ({ kind }) => kind === target.kind,
  );
  const defaultName = targetDefinition?.defaultName;
  const roots = optionalModuleRoots(
    modules,
    target,
    groups,
    databaseIds,
    defaultName,
  );
  const fixedModuleIds = new Set([
    ...presetModules,
    ...(foreignRequirements?.modules ?? []),
    ...(target.requirements?.map((requirement) => requirement.moduleId) ?? []),
    ...(targetDefinition?.requiredModules ?? []),
  ]);
  const requiredModuleIds = new Set([
    ...fixedModuleIds,
    ...(requiredModules ?? []),
  ]);
  const attached = modules.filter(
    ({ id }) =>
      requiredModuleIds.has(id) ||
      target.modules.includes(id) ||
      database?.groups.some(({ selected }) => id === selected) === true,
  );
  const supported = (module: CatalogModule) =>
    (module.supportedRuntimes ?? defaultSupportedRuntimes).includes(runtime);
  return (
    <section className="pt-1">
      <TargetProviderControls
        database={database}
        groups={groups}
        catalog={catalog}
        target={target}
        defaultName={defaultName}
        modules={modules}
        fixedModuleIds={fixedModuleIds}
        attached={attached}
        supported={supported}
        providerCapability={providerCapability}
        providerOptions={providerOptions}
        serverOptions={serverOptions}
        onSelectModuleChoice={onSelectModuleChoice}
      />
      {target.kind !== "workspace" &&
        !providerOptions &&
        !needsDatabaseProvider(catalog, target) &&
        groups.every(({ required, selected }) => !required || selected) && (
          <TargetModuleList
            roots={roots}
            modules={modules}
            catalogFailed={catalogFailed}
            attached={attached}
            supported={supported}
            catalog={catalog}
            moduleOwner={owner}
            requiredModuleIds={requiredModuleIds}
            target={target}
            supportSelections={supportSelections}
            onToggleModule={onToggleModule}
            onToggleSupportModule={onToggleSupportModule}
          />
        )}

      <TargetSettings
        catalog={catalog}
        {...(database ? { database } : {})}
        nameError={nameError}
        onRemoveTarget={onRemoveTarget}
        onRenamePresetTarget={onRenamePresetTarget}
        onRenameTargetBindings={onRenameTargetBindings}
        showSettings={showSettings}
        target={target}
        targetIndex={targetIndex}
        targets={targets}
      />
    </section>
  );
};

const McpServerOptions = ({
  target,
  editor,
}: {
  target: TargetInstance;
  editor: ReturnType<typeof useTargetEditor>;
}) => {
  const form = useRecipeBuilderFormContext();
  const values = useSelector(form.store, (state) => state.values);
  const assignment = mcpServerAssignment(editor.catalog, target, values);
  if (!assignment || assignment.server) return null;
  return (
    <ProviderChoices
      label="MCP server"
      choices={assignment.choices.map((server) => ({
        value: server.toKey(),
        label: server.name || server.kind,
      }))}
      onSelect={(id) => {
        const server = assignment.choices.find(
          (candidate) => candidate.toKey() === id,
        );
        if (server) editor.setMcpServer(target, server);
      }}
    />
  );
};

export const ActiveTargetConfiguration = ({
  editor,
}: {
  editor: ReturnType<typeof useTargetEditor>;
}) => {
  const target = editor.activeTarget;
  const database = useDatabaseOptions(
    target && {
      ...target,
      modules: [...target.modules, ...(editor.activeRequiredModules ?? [])],
    },
  );
  if (!target) return null;
  const serverOptions = mcpUiRelationship(editor.catalog, target) ? (
    <McpServerOptions target={target} editor={editor} />
  ) : null;
  return (
    <TargetConfiguration
      key={target.id}
      catalog={editor.catalog}
      {...(editor.isDatabaseTarget(target)
        ? {
            database: {
              ...database,
              groups: database.groups
                .map((group) => ({
                  ...group,
                  choices: group.choices.filter(({ value }) =>
                    editor.acceptsDatabaseProvider(target, value),
                  ),
                }))
                .filter(({ choices }) => choices.length > 0),
              onSelect: (provider: string) =>
                editor.selectDatabaseProvider(target, provider),
            },
          }
        : {})}
      catalogFailed={editor.catalogFailed}
      nameError={editor.nameErrorFor(target)}
      showSettings={editor.showActiveTargetSettings}
      catalogOwner={editor.catalogOwnersByTargetId.get(target.id)}
      onRemoveTarget={editor.removeTarget}
      onRenameTargetBindings={(previous, name) =>
        editor.renameTargetBindings(target, previous, name)
      }
      onRenamePresetTarget={
        editor.isPresetTarget(target)
          ? (name) => editor.renamePresetTarget(target, name)
          : undefined
      }
      onSelectModuleChoice={(choice, removals) =>
        editor.selectModuleChoice(target, choice, removals)
      }
      serverOptions={serverOptions}
      onToggleModule={editor.toggleModule}
      onToggleSupportModule={editor.toggleSupportModule}
      providerCapability={editor.activeProviderChoice?.capability}
      providerOptions={
        editor.activeProviderChoice && (
          <ProviderChoices
            label={choiceLabel(editor.activeProviderChoice.capability)}
            choices={editor.activeProviderChoice.providers.map(
              ({ moduleId, title }) => ({ value: moduleId, label: title }),
            )}
            onSelect={(id) => editor.chooseProvider(target, id)}
          />
        )
      }
      foreignRequirements={editor.activeForeignRequirements}
      requiredModules={editor.activeRequiredModules}
      supportSelections={editor.supportSelections}
      target={target}
      targetIndex={editor.activeTargetIndex}
      targets={editor.targets}
    />
  );
};
