"use client";

import {
  makeRuntime,
  type RuntimeDefaults,
  type RuntimeName,
} from "@repo/domain/StackConfig";
import { useSelector } from "@tanstack/react-form";
import { String as Str } from "effect";
import { Check } from "lucide-react";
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
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Toggle } from "~/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import type { RecipeBuilderCatalog } from "../../workers/recipe-builder/domain";
import { catalogToolDefaults } from "./form";
import {
  useRecipeBuilderCatalog,
  useRecipeBuilderFormContext,
} from "./recipe-builder-context";

type ToolField = "monorepo" | "lint" | "format" | "test";

const toolDescriptions: Record<ToolField, string> = {
  monorepo: "Runs tasks across apps and packages.",
  lint: "Checks code for common mistakes.",
  format: "Keeps code formatting consistent.",
  test: "Runs the project’s test suite.",
};

const toolingForRuntime = (
  catalog: RecipeBuilderCatalog,
  config: RuntimeDefaults & { runtime: { _tag: RuntimeName } },
  runtime: RuntimeName,
) => {
  const previous = catalogToolDefaults(catalog, config.runtime._tag);
  const defaults = catalogToolDefaults(catalog, runtime);
  const choice = <K extends ToolField | "typescript">(field: K) => {
    const current = config[field];
    return current !== previous[field] &&
      catalog.configuration[field].some(
        ({ value, supportedRuntimes }) =>
          value === current && supportedRuntimes.includes(runtime),
      )
      ? current
      : defaults[field];
  };
  return {
    typescript: choice("typescript"),
    monorepo: choice("monorepo"),
    lint: choice("lint"),
    format: choice("format"),
    test: choice("test"),
  };
};

export const ProjectFields = ({
  section,
}: {
  section: "project" | "tools";
}) => {
  const form = useRecipeBuilderFormContext();
  const { catalog } = useRecipeBuilderCatalog();
  const config = useSelector(form.store, (state) => state.values.config);
  const developerExperienceModules = useSelector(
    form.store,
    (state) => state.values.developerExperienceModules,
  );
  const gitEnabled = useSelector(
    form.store,
    (state) => state.values.gitEnabled,
  );
  const choices = catalog?.configuration;
  const git = choices?.git[0];
  const requiresGit = (choice: NonNullable<typeof choices>["devenv"][number]) =>
    choice.dependencies.some(
      (dependency) =>
        dependency._tag === "required-module" &&
        dependency.moduleId === git?.id,
    );
  const gitDependents = new Set(
    choices?.devenv.filter(requiresGit).map(({ value }) => value),
  );
  const runtime = config.runtime._tag;
  const packageManager =
    config.runtime._tag === "node"
      ? config.runtime.packageManager
      : config.runtime._tag;
  const configure = (updates: Partial<typeof config>) =>
    form.setFieldValue("config", (current) => ({ ...current, ...updates }));
  const updateTool = (field: ToolField, value: string) =>
    configure({
      [field]: value || undefined,
    });

  return (
    <FieldGroup className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {section !== "tools" && (
        <>
          <form.Field
            name="config.name"
            children={(field) => {
              const isInvalid =
                field.state.meta.isTouched && !field.state.meta.isValid;
              return (
                <Field className="sm:col-span-2" data-invalid={isInvalid}>
                  <FieldLabel htmlFor="stack-project-name">
                    Project name
                  </FieldLabel>
                  <Input
                    id="stack-project-name"
                    name={field.name}
                    value={field.state.value}
                    required
                    spellCheck={false}
                    aria-invalid={isInvalid}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={() => {
                      field.handleChange(field.state.value.trim());
                      field.handleBlur();
                    }}
                  />
                  {isInvalid && <FieldError errors={field.state.meta.errors} />}
                </Field>
              );
            }}
          />

          <Field className="sm:col-span-2">
            <FieldLabel id="stack-runtime-label">Runtime</FieldLabel>
            <ToggleGroup
              aria-labelledby="stack-runtime-label"
              value={[runtime]}
              variant="outline"
              className="grid w-full grid-cols-3"
              onValueChange={(values) => {
                const value = values[0] ?? runtime;
                const nextRuntime =
                  value === "bun" || value === "deno" ? value : "node";
                if (nextRuntime === runtime) return;
                configure({
                  runtime: makeRuntime(nextRuntime, packageManager),
                  ...(catalog
                    ? toolingForRuntime(catalog, config, nextRuntime)
                    : {}),
                });
              }}
            >
              <ToggleGroupItem value="bun" className="w-full">
                Bun
              </ToggleGroupItem>
              <ToggleGroupItem value="node" className="w-full">
                Node
              </ToggleGroupItem>
              <ToggleGroupItem value="deno" className="w-full">
                Deno
              </ToggleGroupItem>
            </ToggleGroup>
          </Field>

          {runtime === "node" && (
            <ConfigurationSelect
              id="stack-package-manager"
              label="Package manager"
              value={packageManager}
              options={
                runtime !== "node"
                  ? [
                      {
                        value: runtime,
                        label: runtime === "deno" ? "Deno" : "Bun",
                      },
                    ]
                  : [
                      { value: "pnpm", label: "pnpm" },
                      { value: "npm", label: "npm" },
                    ]
              }
              disabled={runtime !== "node"}
              onChange={(value) => {
                const current = form.state.values.config;
                if (
                  current.runtime._tag !== "node" ||
                  (value !== "pnpm" && value !== "npm")
                )
                  return;
                form.setFieldValue("config", {
                  ...current,
                  runtime: { ...current.runtime, packageManager: value },
                });
              }}
            />
          )}
        </>
      )}
      {section !== "project" && (
        <>
          {!!choices?.typescript.length && (
            <ConfigurationSelect
              id="stack-typescript"
              label="TypeScript"
              description="Selects the TypeScript version used for type checking."
              value={config.typescript ?? "6"}
              options={choices.typescript.map((choice) => ({
                value: choice.value,
                label: choice.title,
                disabled: !choice.supportedRuntimes.includes(runtime),
              }))}
              onChange={(value) =>
                configure({
                  typescript: value === "7" ? "7" : "6",
                })
              }
            />
          )}

          {choices && (
            <>
              {(["monorepo", "lint", "format", "test"] as const).map(
                (field) =>
                  (choices[field].length > 0 || Boolean(config[field])) && (
                    <ConfigurationSelect
                      key={field}
                      id={`stack-${field}`}
                      description={toolDescriptions[field]}
                      label={
                        field === "monorepo"
                          ? "Monorepo"
                          : Str.capitalize(field)
                      }
                      value={config[field] ?? ""}
                      options={
                        choices?.[field].map((choice) => ({
                          value: choice.value,
                          label: choice.supportedRuntimes.includes(runtime)
                            ? choice.title
                            : `${choice.title} (unavailable with ${runtime})`,
                          disabled: !choice.supportedRuntimes.includes(runtime),
                        })) ?? []
                      }
                      allowClear
                      onChange={(value) => updateTool(field, value)}
                    />
                  ),
              )}

              {(git || choices.devenv.length > 0) && (
                <FieldSet className="sm:col-span-2">
                  <FieldLegend variant="label" className="mb-2">
                    Repository and DX
                  </FieldLegend>
                  <FieldGroup
                    variant="outlined"
                    className="grid grid-cols-1 gap-px bg-border sm:grid-cols-2"
                  >
                    {git && (
                      <ConfigurationToggle
                        id="stack-git"
                        title={git.title}
                        description={git.description}
                        checked={gitEnabled}
                        onCheckedChange={(enabled) => {
                          form.setFieldValue("gitEnabled", enabled);
                          if (!enabled) {
                            form.setFieldValue(
                              "developerExperienceModules",
                              (current) =>
                                current.filter((id) => !gitDependents.has(id)),
                            );
                          }
                        }}
                      />
                    )}
                    {choices.devenv.map((choice) => (
                      <ConfigurationToggle
                        key={choice.value}
                        id={`stack-${choice.value}`}
                        title={choice.title}
                        description={choice.description}
                        checked={developerExperienceModules.includes(
                          choice.value,
                        )}
                        disabled={
                          !choice.supportedRuntimes.includes(runtime) ||
                          (!gitEnabled && requiresGit(choice))
                        }
                        onCheckedChange={() =>
                          form.setFieldValue(
                            "developerExperienceModules",
                            (current) =>
                              current.includes(choice.value)
                                ? current.filter((id) => id !== choice.value)
                                : [...current, choice.value],
                          )
                        }
                      />
                    ))}
                  </FieldGroup>
                </FieldSet>
              )}
            </>
          )}
        </>
      )}
    </FieldGroup>
  );
};

type ConfigurationSelectProps = {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly description?: string;
  readonly options: ReadonlyArray<{
    readonly value: string;
    readonly label: string;
    readonly disabled?: boolean;
  }>;
  readonly disabled?: boolean;
  readonly allowClear?: boolean;
  readonly onChange: (value: string) => void;
};

const ConfigurationSelect = ({
  id,
  label,
  description,
  value,
  options,
  disabled = false,
  allowClear = false,
  onChange,
}: ConfigurationSelectProps) => {
  const selectedOption = options.find((option) => option.value === value);
  const unavailable =
    !disabled &&
    value.length > 0 &&
    (selectedOption === undefined || selectedOption.disabled === true);
  return (
    <Field
      data-disabled={disabled}
      data-invalid={unavailable}
      className={
        description
          ? "sm:col-span-2 sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(8rem,38%)] sm:items-center sm:gap-x-4"
          : undefined
      }
    >
      <div className="space-y-1">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {description && (
          <FieldDescription id={id + "-description"}>
            {description}
          </FieldDescription>
        )}
      </div>
      <Select
        value={value || "__none__"}
        disabled={disabled}
        onValueChange={(nextValue) =>
          onChange(nextValue === "__none__" ? "" : (nextValue ?? ""))
        }
      >
        <SelectTrigger
          id={id}
          className="w-full"
          aria-invalid={unavailable}
          aria-describedby={description ? id + "-description" : undefined}
        >
          <SelectValue>
            {value.length === 0
              ? "None"
              : (options.find((option) => option.value === value)?.label ??
                `${value} (unavailable)`)}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {allowClear && <SelectItem value="__none__">None</SelectItem>}
            {options.map((option) => (
              <SelectItem
                key={option.value}
                value={option.value}
                disabled={option.disabled}
              >
                {option.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {unavailable && (
        <FieldError>{value} is unavailable. Choose another option.</FieldError>
      )}
    </Field>
  );
};

type ConfigurationToggleProps = {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly checked: boolean;
  readonly disabled?: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
};

const ConfigurationToggle = ({
  id,
  title,
  description,
  checked,
  disabled = false,
  onCheckedChange,
}: ConfigurationToggleProps) => {
  return (
    <Toggle
      id={id}
      variant="outline"
      pressed={checked}
      disabled={disabled}
      onPressedChange={onCheckedChange}
      className="h-auto min-h-11 min-w-0 justify-center rounded-none border-0 bg-background px-2 py-2 text-center whitespace-normal"
    >
      {checked ? <Check data-icon="inline-start" aria-hidden="true" /> : null}
      <span className="text-sm font-medium text-foreground">{title}</span>
      <span className="sr-only">{description}</span>
    </Toggle>
  );
};
