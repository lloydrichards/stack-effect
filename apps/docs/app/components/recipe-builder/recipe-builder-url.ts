import {
  CatalogSources,
  formatCatalogSource,
  OFFICIAL_CATALOG_SOURCE,
} from "@repo/domain/Catalog";
import {
  encodeRecipeTargetSpecs,
  mergeRecipeTargets,
  RecipeTargetString,
} from "@repo/domain/Recipe";
import { DependencyBinding } from "@repo/domain/Selection";
import {
  makeRuntime,
  Runtime,
  runtimeForPackageManager,
  TelemetrySignal,
  telemetryFromSignals,
} from "@repo/domain/StackConfig";
import { Array as Arr, Option, Order, Schema } from "effect";
import {
  initialRecipeBuilderValues,
  ownerKey,
  RecipeBuilderFormValues,
  type TargetInstance,
  toRecipePreviewInput,
} from "./form";

const defaults = initialRecipeBuilderValues.config;

const RecipeUrl = Schema.Struct({
  name: Schema.optional(Schema.String),
  target: Schema.Array(RecipeTargetString),
  bindings: Schema.Array(Schema.fromJsonString(DependencyBinding)),
  dependencies: Schema.Array(
    Schema.fromJsonString(
      Schema.Struct({
        from: Schema.String,
        module: Schema.String,
        to: Schema.String,
        requires: Schema.String,
        addedTarget: Schema.Boolean,
        addedModule: Schema.Boolean,
      }),
    ),
  ),
  runtime: Schema.optional(Schema.Literals(["bun", "deno", "node"])),
  packageManager: Schema.optional(
    Schema.Literals(["bun", "deno", "pnpm", "npm"]),
  ),
  typescript: Schema.optional(Schema.Literals(["6", "7"])),
  monorepo: Schema.optional(Schema.String),
  lint: Schema.optional(Schema.String),
  format: Schema.optional(Schema.String),
  test: Schema.optional(Schema.String),
  telemetry: Schema.Array(TelemetrySignal),
  noGit: Schema.Boolean,
}).check(
  Schema.makeFilter(({ runtime, packageManager }) =>
    packageManager !== undefined &&
    runtimeForPackageManager(packageManager) !== (runtime ?? "bun")
      ? "Runtime and package manager conflict."
      : undefined,
  ),
);

type RecipeUrl = typeof RecipeUrl.Type;

const scalarRecipeParameters = [
  "name",
  "runtime",
  "package-manager",
  "typescript",
  "monorepo",
  "lint",
  "format",
  "test",
  "no-git",
] as const;

const knownRecipeParameters = new Set([
  ...scalarRecipeParameters,
  "target",
  "catalog",
  "dependency",
  "bind-target",
  "telemetry",
]);

const encodeBinding = Schema.encodeSync(
  Schema.fromJsonString(DependencyBinding),
);

const decodeUrl = Schema.decodeUnknownOption(RecipeUrl);

const invalidRecipeUrl = {
  issue:
    "This shared recipe URL is invalid. Fix its query parameters before using it.",
} as const;

type ValidRecipeUrl = {
  readonly initialValues: RecipeBuilderFormValues;
  readonly issue: undefined;
};

type InvalidRecipeUrl = {
  readonly initialValues: RecipeBuilderFormValues;
  readonly issue: string;
};

export type DecodedRecipeUrl = ValidRecipeUrl | InvalidRecipeUrl;

/** `official` or `<name>=<url>`, split at the first `=` as the CLI flag is. */
const parseCatalogParameter = (entry: string) => {
  const separator = entry.indexOf("=");

  return separator === -1
    ? { name: entry }
    : { name: entry.slice(0, separator), url: entry.slice(separator + 1) };
};

type DecodedCatalogs =
  | { readonly catalogs: CatalogSources | undefined; readonly issue?: never }
  | { readonly issue: string };

const decodeCatalogParameters = (
  entries: ReadonlyArray<string>,
): DecodedCatalogs => {
  if (entries.length === 0) return { catalogs: undefined };

  const decoded = Schema.decodeUnknownOption(CatalogSources)(
    entries.map(parseCatalogParameter),
  );

  if (Option.isNone(decoded))
    return {
      issue:
        'This shared recipe lists invalid catalogs. Each catalog parameter must be "official" or <name>=<https URL>, without repeats.',
    };

  // An explicit official-only list is the default set, so it is stored as absent.
  return {
    catalogs: decoded.value.every(
      (source) => source.name === OFFICIAL_CATALOG_SOURCE,
    )
      ? undefined
      : decoded.value,
  };
};

const toFormTargets = (
  targets: ReadonlyArray<RecipeTargetString>,
): ReadonlyArray<TargetInstance> => {
  const formTargets: Array<TargetInstance> = [];
  targets.forEach(({ target, modules }) => {
    if (target.kind === "workspace") return;
    formTargets.push({
      id: `url-${target.kind}-${target.name || "default"}-${formTargets.length + 1}`,
      kind: target.kind,
      name: target.name,
      modules,
    });
  });

  return formTargets;
};

// Attach each dependency edge to the target it requires, or undefined when an
// edge names a module its targets do not select.
const withDependencies = (
  targets: ReadonlyArray<TargetInstance>,
  dependencies: RecipeUrl["dependencies"],
) => {
  const targetsByOwner = new Map(
    targets.map((target) => [ownerKey(target), target]),
  );

  for (const edge of dependencies) {
    const source = targetsByOwner.get(edge.from);
    const destination = targetsByOwner.get(edge.to);

    if (
      !source?.modules.includes(edge.module) ||
      !destination?.modules.includes(edge.requires) ||
      (source.id === destination.id && edge.module === edge.requires)
    )
      return undefined;
    targetsByOwner.set(edge.to, {
      ...destination,
      addedByDependency: edge.addedTarget,
      requirements: [
        ...(destination.requirements ?? []),
        {
          sourceTargetId: source.id,
          sourceModuleId: edge.module,
          moduleId: edge.requires,
          addedModule: edge.addedModule,
        },
      ],
    });
  }

  return [...targetsByOwner.values()];
};

const toInitialValues = (
  recipe: RecipeUrl,
  catalogs: CatalogSources | undefined,
): RecipeBuilderFormValues | undefined => {
  const packageManager = recipe.packageManager ?? "bun";
  const runtime = recipe.runtime ?? "bun";

  const config = {
    name: recipe.name ?? defaults.name,
    runtime: makeRuntime(runtime, packageManager),
    typescript: recipe.typescript,
    telemetry: recipe.telemetry.length
      ? telemetryFromSignals(recipe.telemetry)
      : undefined,
    monorepo: recipe.monorepo,
    lint: recipe.lint,
    format: recipe.format,
    test: recipe.test,
    catalogs,
  };

  const targets = mergeRecipeTargets(recipe.target);

  const workspaceTargets = targets.filter(
    (target) => target.target.kind === "workspace",
  );

  if (workspaceTargets.some((target) => target.target.name !== config.name)) {
    return undefined;
  }

  const workspaceModules = Arr.dedupe(
    workspaceTargets.flatMap((target) => target.modules.map(String)),
  );

  if (
    recipe.noGit &&
    (workspaceModules.includes("workspace-devenv-git") ||
      workspaceModules.includes("workspace-devenv-husky"))
  ) {
    return undefined;
  }

  const formTargets = withDependencies(
    toFormTargets(targets),
    recipe.dependencies,
  );

  if (formTargets === undefined) return undefined;

  const formValues = {
    config,
    gitEnabled: !recipe.noGit,
    developerExperienceModules: workspaceModules.filter(
      (module) => module !== "workspace-devenv-git",
    ),
    targets: formTargets,
    supportSelections: [],
  };

  const decoded = Schema.decodeOption(RecipeBuilderFormValues)(
    recipe.bindings.length
      ? { ...formValues, bindings: recipe.bindings }
      : formValues,
  );

  return Option.getOrUndefined(decoded);
};

const hasDuplicateModules = (targets: ReadonlyArray<RecipeTargetString>) =>
  targets.some(
    (target) =>
      new Set(target.modules.map(String)).size !== target.modules.length,
  );

export const decodeRecipeBuilderUrl = (
  searchParams: URLSearchParams,
): DecodedRecipeUrl => {
  if ([...searchParams.keys()].some((key) => !knownRecipeParameters.has(key))) {
    return { ...invalidRecipeUrl, initialValues: initialRecipeBuilderValues };
  }

  if (
    scalarRecipeParameters.some((key) => searchParams.getAll(key).length > 1)
  ) {
    return { ...invalidRecipeUrl, initialValues: initialRecipeBuilderValues };
  }

  const decoded = decodeUrl({
    name: searchParams.get("name") ?? undefined,
    target: searchParams.getAll("target"),
    telemetry: searchParams.getAll("telemetry"),
    dependencies: searchParams.getAll("dependency"),
    bindings: searchParams.getAll("bind-target"),
    runtime: searchParams.get("runtime") ?? undefined,
    packageManager: searchParams.get("package-manager") ?? undefined,
    typescript: searchParams.get("typescript") ?? undefined,
    monorepo: searchParams.get("monorepo") ?? undefined,
    lint: searchParams.get("lint") ?? undefined,
    format: searchParams.get("format") ?? undefined,
    test: searchParams.get("test") ?? undefined,
    noGit: searchParams.has("no-git"),
  });

  if (Option.isNone(decoded)) {
    return { ...invalidRecipeUrl, initialValues: initialRecipeBuilderValues };
  }

  if (hasDuplicateModules(decoded.value.target)) {
    return { ...invalidRecipeUrl, initialValues: initialRecipeBuilderValues };
  }

  const catalogs = decodeCatalogParameters(searchParams.getAll("catalog"));

  if (catalogs.issue !== undefined) {
    return { issue: catalogs.issue, initialValues: initialRecipeBuilderValues };
  }

  const initialValues = toInitialValues(decoded.value, catalogs.catalogs);

  return initialValues === undefined
    ? { ...invalidRecipeUrl, initialValues: initialRecipeBuilderValues }
    : { initialValues, issue: undefined };
};

export const encodeRecipeBuilderUrl = (
  values: RecipeBuilderFormValues,
): URLSearchParams => {
  const params = new URLSearchParams();

  const previewInput = toRecipePreviewInput(values);

  const targets = previewInput.recipe.targets.flatMap((target) =>
    target.target.kind === "workspace"
      ? [
          {
            target: target.target,
            modules: target.modules.filter(
              (module) => module !== "workspace-devenv-git",
            ),
          },
        ].filter((target) => target.modules.length > 0)
      : [{ target: target.target, modules: target.modules }],
  );

  params.set("name", values.config.name);
  values.config.catalogs?.forEach((source) =>
    params.append("catalog", formatCatalogSource(source)),
  );
  encodeRecipeTargetSpecs(targets)
    .sort(Order.String)
    .forEach((target) => params.append("target", target));
  values.bindings
    ?.map((binding) => encodeBinding(binding))
    .sort(Order.String)
    .forEach((binding) => params.append("bind-target", binding));
  values.targets
    .flatMap((target) =>
      (target.requirements ?? []).flatMap((requirement) => {
        const source = values.targets.find(
          ({ id }) => id === requirement.sourceTargetId,
        );

        return source?.modules.includes(requirement.sourceModuleId) &&
          target.modules.includes(requirement.moduleId)
          ? [
              JSON.stringify({
                from: ownerKey(source),
                module: requirement.sourceModuleId,
                to: ownerKey(target),
                requires: requirement.moduleId,
                addedTarget: target.addedByDependency === true,
                addedModule: requirement.addedModule,
              }),
            ]
          : [];
      }),
    )
    .sort(Order.String)
    .forEach((edge) => params.append("dependency", edge));

  for (const signal of TelemetrySignal.literals) {
    if (values.config.telemetry?.[signal]) params.append("telemetry", signal);
  }

  const { runtime } = values.config;

  if (!Runtime.guards.bun(runtime)) {
    params.set("runtime", runtime._tag);
    params.set(
      "package-manager",
      Runtime.guards.deno(runtime) ? "deno" : runtime.packageManager,
    );
  }

  (["typescript", "monorepo", "lint", "format", "test"] as const).forEach(
    (field) => {
      const value = values.config[field];

      if (value !== undefined) params.set(field, value);
    },
  );

  if (!values.gitEnabled) params.set("no-git", "");

  return params;
};
