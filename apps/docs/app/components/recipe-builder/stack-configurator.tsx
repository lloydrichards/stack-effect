"use client";

import { ModuleDependency } from "@repo/domain/Catalog";
import {
  makeRuntime,
  TelemetrySignal,
  telemetryFromSignals,
  Runtime,
  type RuntimeDefaults,
  type RuntimeName,
} from "@repo/domain/StackConfig";
import { useSelector } from "@tanstack/react-form";
import { String as Str } from "effect";
import { Check } from "lucide-react";
import { Checkbox } from "~/components/atoms/checkbox";
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "~/components/atoms/field";
import { Toggle } from "~/components/atoms/toggle";
import { ToggleGroup, ToggleGroupItem } from "~/components/atoms/toggle-group";
import { SelectField } from "~/components/molecules/select-field";
import { TextField } from "~/components/molecules/text-field";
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
  config: RuntimeDefaults,
  runtime: RuntimeName,
) => {
  const choice = <K extends ToolField | "typescript">(field: K) => {
    const current = config[field];

    if (current === "") return current;

    return catalog.configuration[field].some(
      ({ value, supportedRuntimes }) =>
        value === current && supportedRuntimes.includes(runtime),
    )
      ? current
      : undefined;
  };

  return {
    typescript: choice("typescript"),
    monorepo: choice("monorepo"),
    lint: choice("lint"),
    format: choice("format"),
    test: choice("test"),
  };
};

export const ProjectFields = () => {
  const form = useRecipeBuilderFormContext();
  const { catalog } = useRecipeBuilderCatalog();
  const config = useSelector(form.store, (state) => state.values.config);
  const runtime = config.runtime._tag;

  const packageManager = Runtime.guards.node(config.runtime)
    ? config.runtime.packageManager
    : config.runtime._tag;

  return (
    <FieldGroup className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <form.Field
        name="config.name"
        children={(field) => {
          const isInvalid =
            field.state.meta.isTouched && !field.state.meta.isValid;

          return (
            <TextField
              className="sm:col-span-2"
              id="stack-project-name"
              label="Project name"
              name={field.name}
              value={field.state.value}
              required
              spellCheck={false}
              invalid={isInvalid}
              errors={isInvalid ? field.state.meta.errors : undefined}
              onChange={(event) => field.handleChange(event.target.value)}
              onBlur={() => {
                field.handleChange(field.state.value.trim());
                field.handleBlur();
              }}
            />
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
            form.setFieldValue("config", (current) => {
              const updated = {
                ...current,
                runtime: makeRuntime(nextRuntime, packageManager),
              };

              return catalog
                ? {
                    ...updated,
                    ...toolingForRuntime(catalog, config, nextRuntime),
                  }
                : updated;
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
        <SelectField
          id="stack-package-manager"
          label="Package manager"
          value={packageManager}
          options={[
            { value: "pnpm", label: "pnpm" },
            { value: "npm", label: "npm" },
          ]}
          onChange={(value) => {
            const current = form.state.values.config;

            if (
              !Runtime.guards.node(current.runtime) ||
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
    </FieldGroup>
  );
};

export const ToolingFields = () => {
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
        ModuleDependency.guards["required-module"](dependency) &&
        dependency.moduleId === git?.id,
    );

  const gitDependents = new Set(
    choices?.devenv.filter(requiresGit).map(({ value }) => value),
  );

  const runtime = config.runtime._tag;
  const inherited = catalog && catalogToolDefaults(catalog, runtime);

  const configure = (updates: RuntimeDefaults) =>
    form.setFieldValue("config", (current) => ({ ...current, ...updates }));

  return (
    <FieldGroup className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <FieldSet className="sm:col-span-2">
        <FieldLegend variant="label">Telemetry signals</FieldLegend>
        <div className="flex flex-wrap gap-4">
          {TelemetrySignal.literals.map((signal) => (
            <div key={signal} className="flex items-center gap-2">
              <Checkbox
                id={`stack-telemetry-${signal}`}
                checked={config.telemetry?.[signal] ?? false}
                onCheckedChange={(checked) =>
                  form.setFieldValue("config.telemetry", (current) => {
                    const selected = TelemetrySignal.literals.filter((s) =>
                      s === signal ? checked : current?.[s],
                    );

                    return selected.length
                      ? telemetryFromSignals(selected)
                      : undefined;
                  })
                }
              />
              <FieldLabel htmlFor={`stack-telemetry-${signal}`}>
                {Str.capitalize(signal)}
              </FieldLabel>
            </div>
          ))}
        </div>
      </FieldSet>
      {inherited && !!choices?.typescript.length && (
        <SelectField
          id="stack-typescript"
          label="TypeScript"
          description="Selects the TypeScript version used for type checking."
          value={config.typescript ?? inherited.typescript}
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
                <SelectField
                  key={field}
                  id={`stack-${field}`}
                  description={toolDescriptions[field]}
                  label={
                    field === "monorepo" ? "Monorepo" : Str.capitalize(field)
                  }
                  value={config[field] ?? inherited?.[field] ?? ""}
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
                  onChange={(value) => configure({ [field]: value })}
                />
              ),
          )}

          {(git || choices.devenv.length > 0) && (
            <FieldSet className="sm:col-span-2">
              <FieldLegend variant="label" className="mb-2">
                Repository and DX
              </FieldLegend>
              <FieldGroup
                variant="divided"
                className="grid grid-cols-1 sm:grid-cols-2"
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
                    checked={developerExperienceModules.includes(choice.value)}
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
    </FieldGroup>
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
      variant="tile"
      pressed={checked}
      disabled={disabled}
      onPressedChange={onCheckedChange}
      className="h-auto min-h-11 min-w-0 justify-center text-center"
    >
      {checked ? <Check data-icon="inline-start" aria-hidden="true" /> : null}
      <span className="text-sm font-medium">{title}</span>
      <span className="sr-only">{description}</span>
    </Toggle>
  );
};
