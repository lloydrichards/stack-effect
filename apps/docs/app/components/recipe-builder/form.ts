import {
  ModuleId,
  TargetIdentity,
  TargetKind,
  TargetName,
  CatalogSources,
  selectsOfficialCatalog,
} from "@repo/domain/Catalog";
import type { RecipePreviewInput } from "@repo/domain/Recipe";
import { DependencyBinding } from "@repo/domain/Selection";
import {
  defaultsForRuntime,
  ProjectName as StackProjectName,
  Runtime,
  type RuntimeName,
  type RuntimeDefaults,
  STACK_CONFIG_SCHEMA_URL,
  StackConfig,
  StackConfigDefaults,
} from "@repo/domain/StackConfig";
import { useForm } from "@tanstack/react-form";
import { Array as Arr, Context, Option, Schema } from "effect";
import type { RecipeBuilderCatalog } from "../../workers/recipe-builder/domain";
import { mcpUiPreviewSelection } from "./mcp-ui-selection";
import { needsDatabaseProvider } from "./module-choices";

/** The CLI project name rule, minus `.`, which only makes sense with `--root`. */
export const ProjectName = Schema.String.check(
  Schema.makeFilter((name) => {
    if (name.trim().length === 0) return "Enter a project name.";

    return (
      (name.trim() !== "." && Schema.is(StackProjectName)(name)) ||
      "Use a project name that is a single safe directory name."
    );
  }),
);

export const KebabTargetName = TargetName.check(
  Schema.isPattern(
    /^(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*)?$/,
    {
      message:
        "Use lowercase letters, numbers, and single hyphens; separate folders with /.",
    },
  ),
);

/** Absent sources mean the official catalog only, as in `stack.effect.json`. */
export const usesOfficialCatalog = (
  catalogs: CatalogSources | undefined,
): boolean => catalogs === undefined || selectsOfficialCatalog(catalogs);

const StackConfiguration = Schema.Struct({
  name: ProjectName,
  runtime: Runtime,
  typescript: Schema.optional(Schema.Literals(["6", "7"])),
  lint: Schema.optional(Schema.String),
  format: Schema.optional(Schema.String),
  test: Schema.optional(Schema.String),
  monorepo: Schema.optional(Schema.String),
  /** Absent selects the official catalog only, as in `stack.effect.json`. */
  catalogs: Schema.optional(CatalogSources),
});

const TargetModuleRequirement = Schema.Struct({
  sourceTargetId: Schema.String,
  sourceModuleId: Schema.String,
  moduleId: Schema.String,
  addedModule: Schema.Boolean,
});

export type TargetModuleRequirement = typeof TargetModuleRequirement.Type;

const TargetInstance = Schema.Struct({
  id: Schema.String,
  kind: Schema.String,
  name: KebabTargetName,
  modules: Schema.Array(Schema.String),
  requirements: Schema.optional(Schema.Array(TargetModuleRequirement)),
  addedByDependency: Schema.optional(Schema.Boolean),
  requestedDatabaseCapability: Schema.optional(Schema.String),
});

export type TargetInstance = typeof TargetInstance.Type;

export const ownerKey = (owner: {
  readonly kind: string;
  readonly name: string;
}): string => `${owner.kind}/${owner.name}`;

export const resolvedOwnerKey = (
  owner: Parameters<typeof ownerKey>[0],
  defaultName?: string,
): string =>
  Option.match(Schema.decodeOption(TargetIdentity)(owner), {
    onNone: () => ownerKey(owner),
    onSome: (identity) => identity.withDefaultName(defaultName).toKey(),
  });

export type SupportConfiguration = {
  readonly owner: { readonly kind: string; readonly name: string };
  readonly parentId: string;
};

const SupportSelection = Schema.Struct({
  owner: Schema.Struct({ kind: Schema.String, name: Schema.String }),
  parentId: Schema.String,
  selected: Schema.Array(Schema.String),
});

export type SupportSelection = typeof SupportSelection.Type;

const RecipeBuilderFormFields = Schema.Struct({
  config: StackConfiguration,
  gitEnabled: Schema.Boolean,
  developerExperienceModules: Schema.Array(Schema.String),
  targets: Schema.Array(TargetInstance),
  bindings: Schema.optionalKey(Schema.Array(DependencyBinding)),
  supportSelections: Schema.Array(SupportSelection),
});

export const RecipeBuilderFormValues = RecipeBuilderFormFields.check(
  Schema.makeFilter(({ targets }) =>
    targets.flatMap((target, index) =>
      targets.some(
        (candidate, candidateIndex) =>
          candidateIndex !== index &&
          candidate.kind === target.kind &&
          candidate.name === target.name,
      )
        ? [
            {
              path: ["targets", index, "name"],
              issue: "Target names must be unique within a target kind.",
            },
          ]
        : [],
    ),
  ),
);

export type RecipeBuilderFormValues = typeof RecipeBuilderFormValues.Type;

const recipeBuilderFormValidator = Schema.toStandardSchemaV1(
  Schema.toType(RecipeBuilderFormValues),
);

const stackConfigDefaults = Context.get(Context.empty(), StackConfigDefaults);

export const initialRecipeBuilderValues: RecipeBuilderFormValues = {
  config: {
    name: "my-effect-app",
    runtime: stackConfigDefaults.runtime,
  },
  gitEnabled: true,
  developerExperienceModules: [],
  targets: [],
  supportSelections: [],
};

export const catalogToolDefaults = (
  catalog: RecipeBuilderCatalog,
  runtime: RuntimeName,
): ReturnType<typeof defaultsForRuntime> => {
  const legacy = defaultsForRuntime(stackConfigDefaults, runtime);
  const official = catalog.sources.some(({ name }) => name === "official");

  const selected = (field: keyof RuntimeDefaults) => {
    const options = catalog.configuration[field];

    if (
      !options.some(
        ({ configurationDefaults }) => configurationDefaults !== undefined,
      )
    )
      return official ? legacy[field] : undefined;

    return options.find(({ configurationDefaults }) =>
      configurationDefaults?.includes(runtime),
    )?.value;
  };

  const version = selected("typescript");

  return {
    typescript:
      version === "6" || version === "7" ? version : legacy.typescript,
    monorepo: selected("monorepo"),
    lint: selected("lint"),
    format: selected("format"),
    test: selected("test"),
  };
};

export const useRecipeBuilderForm = (
  initialValues: RecipeBuilderFormValues = initialRecipeBuilderValues,
) => {
  return useForm({
    defaultValues: initialValues,
    validators: { onChange: recipeBuilderFormValidator },
  });
};

export type RecipeBuilderFormApi = ReturnType<typeof useRecipeBuilderForm>;

export const toRecipePreviewInput = (
  values: RecipeBuilderFormValues,
  catalog?: RecipeBuilderCatalog,
): RecipePreviewInput => {
  const official = usesOfficialCatalog(values.config.catalogs);
  const runtime = values.config.runtime._tag;

  const inherited = catalog
    ? catalogToolDefaults(catalog, runtime)
    : defaultsForRuntime(
        official
          ? stackConfigDefaults
          : { typescript: stackConfigDefaults.typescript },
        runtime,
      );

  const tool = (field: "monorepo" | "lint" | "format" | "test") => {
    const value = values.config[field] ?? inherited[field];

    return value === "" ? undefined : value;
  };

  const gitModule =
    values.gitEnabled &&
    (catalog
      ? catalog.configuration.git[0]?.id
      : official && ModuleId.make("workspace-devenv-git"));

  const supportTargets: ReadonlyArray<TargetInstance> =
    values.supportSelections.flatMap((selection) =>
      selection.selected.length > 0
        ? [
            {
              id: `support-${ownerKey(selection.owner)}`,
              ...selection.owner,
              modules: [selection.parentId, ...selection.selected],
            },
          ]
        : [],
    );

  const selection = catalog
    ? mcpUiPreviewSelection(
        {
          ...values,
          targets: values.targets.filter(
            (target) => !needsDatabaseProvider(catalog, target),
          ),
        },
        catalog,
      )
    : values;

  const targets = Arr.fromIterable(
    [...selection.targets, ...supportTargets]
      .reduce((merged, target) => {
        const defaultName = catalog?.targets.find(
          ({ kind }) => kind === target.kind,
        )?.defaultName;

        const key = resolvedOwnerKey(target, defaultName);
        const existing = merged.get(key);
        merged.set(key, {
          ...target,
          modules: existing
            ? Arr.dedupe([...existing.modules, ...target.modules])
            : target.modules,
        });

        return merged;
      }, new Map<string, TargetInstance>())
      .values(),
  );

  return {
    config: new StackConfig({
      ...values.config,
      typescript: values.config.typescript ?? inherited.typescript,
      monorepo: tool("monorepo"),
      lint: tool("lint"),
      format: tool("format"),
      test: tool("test"),
      $schema: STACK_CONFIG_SCHEMA_URL,
    }),
    recipe: {
      // oxlint-disable-next-line anti-slop/no-conditional-empty-object-spread -- Recipe payloads omit the bindings key when no roles are bound.
      ...(selection.bindings?.length ? { bindings: selection.bindings } : {}),
      targets: [
        ...(gitModule || values.developerExperienceModules.length > 0
          ? [
              {
                target: new TargetIdentity({
                  kind: TargetKind.make("workspace"),
                  name: values.config.name,
                }),
                modules: [
                  ...(gitModule ? [gitModule] : []),
                  ...values.developerExperienceModules.map((id) =>
                    ModuleId.make(id),
                  ),
                ],
              },
            ]
          : []),
        ...targets.map((target) => ({
          target: new TargetIdentity({
            kind: TargetKind.make(target.kind),
            name: target.name,
          }),
          modules: target.modules.map((id) => ModuleId.make(id)),
        })),
      ],
    },
  };
};
