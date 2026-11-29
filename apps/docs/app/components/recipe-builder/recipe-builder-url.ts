import {
  CatalogSources,
  formatCatalogSource,
  OFFICIAL_CATALOG_SOURCE,
  TargetIdentity,
  TargetKind,
  ModuleId,
} from "@repo/domain/Catalog";
import {
  encodeRecipeTargetSpecs,
  mergeRecipeTargets,
  RecipeTargetString,
} from "@repo/domain/Recipe";
import { DependencyBinding } from "@repo/domain/Selection";
import {
  defaultsForRuntime,
  makeRuntime,
  runtimeForPackageManager,
} from "@repo/domain/StackConfig";
import { Array as Arr, Option, Schema } from "effect";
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
  cafeTargets: Schema.Array(Schema.String),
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
  noGit: Schema.Boolean,
  databaseTarget: Schema.optional(RecipeTargetString),
}).check(
  Schema.makeFilter(({ runtime, packageManager }) =>
    (runtime === "bun" &&
      packageManager !== undefined &&
      packageManager !== "bun") ||
    (runtime === "deno" &&
      packageManager !== undefined &&
      packageManager !== "deno") ||
    (runtime === "node" &&
      (packageManager === "bun" || packageManager === "deno"))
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
  "database-target",
] as const;

const knownRecipeParameters = new Set([
  ...scalarRecipeParameters,
  "target",
  "catalog",
  "dependency",
  "cafe-target",
  "bind-target",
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

const isDatabaseModule = (module: string) =>
  module === "package-db-sqlite" || module === "package-db-postgres";

const isDatabaseTarget = ({ target }: RecipeTargetString) =>
  target.kind === "package-db" && (target.name === "db" || target.name === "");

const legacyDatabaseTarget = (
  targets: ReadonlyArray<RecipeTargetString>,
): RecipeTargetString | null | undefined => {
  const modules = Arr.dedupe(
    targets
      .filter(isDatabaseTarget)
      .flatMap((target) => target.modules.filter(isDatabaseModule)),
  );
  if (modules.length > 1) return null;
  return modules.length
    ? {
        target: new TargetIdentity({
          kind: TargetKind.make("package-db"),
          name: "db",
        }),
        modules,
      }
    : undefined;
};

// Non-workspace targets without database modules, which the form selects separately.
const toFormTargets = (
  targets: ReadonlyArray<RecipeTargetString>,
): ReadonlyArray<TargetInstance> =>
  targets
    .filter((target) => target.target.kind !== "workspace")
    .flatMap((target, index) => {
      const modules = target.modules
        .map(String)
        .filter(
          (module) => !isDatabaseTarget(target) || !isDatabaseModule(module),
        );
      return modules.length === 0 &&
        target.modules.length > 0 &&
        isDatabaseTarget(target)
        ? []
        : [
            {
              id: `url-${target.target.kind}-${target.target.name || "default"}-${index + 1}`,
              kind: target.target.kind,
              name: target.target.name,
              modules,
            },
          ];
    });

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

// Upgrade the unpublished Builder URL format at the input boundary.
const migrateCafeBindings = (
  formTargets: ReadonlyArray<TargetInstance>,
  cafeTargets: ReadonlySet<string>,
  workspaceModules: ReadonlyArray<string>,
) => {
  const moduleId = ModuleId.make("workspace-alchemy-cafe");
  const marker = "cafe-app-binding";
  const marked = formTargets.filter(({ modules }) => modules.includes(marker));
  if (
    (marked.length > 0 && !workspaceModules.includes(moduleId)) ||
    [...cafeTargets].some(
      (key) => !marked.some((target) => ownerKey(target) === key),
    )
  )
    return undefined;
  const bindings = marked.map((target) => {
    const role =
      target.kind === "client-foldkit"
        ? "website"
        : target.kind === "cloudflare-worker"
          ? "api"
          : undefined;
    if (role === undefined) return undefined;
    return {
      owner: new TargetIdentity({
        kind: TargetKind.make("workspace"),
        name: "",
      }),
      moduleId,
      role,
      target: new TargetIdentity({
        kind: TargetKind.make(target.kind),
        name: target.name,
      }),
    };
  });
  if (bindings.some((binding) => binding === undefined)) return undefined;
  return {
    bindings: bindings.filter((binding) => binding !== undefined),
    targets: formTargets.flatMap((target) => {
      const modules = target.modules.filter((id) => id !== marker);
      if (modules.length === 0 && cafeTargets.has(ownerKey(target))) return [];
      return [{ ...target, modules }];
    }),
  };
};

const toInitialValues = (
  recipe: RecipeUrl,
  catalogs: CatalogSources | undefined,
): RecipeBuilderFormValues | undefined => {
  const packageManager = recipe.packageManager ?? "bun";
  const runtime = recipe.runtime ?? runtimeForPackageManager(packageManager);
  const runtimeDefaults = defaultsForRuntime(defaults, runtime);
  const config = {
    name: recipe.name ?? defaults.name,
    runtime: makeRuntime(runtime, packageManager),
    typescript: recipe.typescript ?? runtimeDefaults.typescript,
    monorepo: recipe.monorepo ?? runtimeDefaults.monorepo,
    lint: recipe.lint ?? runtimeDefaults.lint,
    format: recipe.format ?? runtimeDefaults.format,
    test: recipe.test ?? runtimeDefaults.test,
    catalogs,
  };
  const targets = mergeRecipeTargets(
    recipe.target.map((spec) =>
      spec.target.kind === "package" &&
      spec.target.name === "db" &&
      spec.modules.some(isDatabaseModule)
        ? {
            ...spec,
            target: new TargetIdentity({
              kind: TargetKind.make("package-db"),
              name: "db",
            }),
          }
        : spec,
    ),
  );
  const workspaceTargets = targets.filter(
    (target) => target.target.kind === "workspace",
  );
  if (workspaceTargets.some((target) => target.target.name !== config.name)) {
    return undefined;
  }
  const workspaceModules = Arr.dedupe(
    workspaceTargets.flatMap((target) => target.modules.map(String)),
  );
  const databaseTarget = recipe.databaseTarget ?? legacyDatabaseTarget(targets);
  if (databaseTarget === null) return undefined;
  if (
    recipe.noGit &&
    (workspaceModules.includes("workspace-devenv-git") ||
      workspaceModules.includes("workspace-devenv-husky"))
  ) {
    return undefined;
  }
  const formTargets = withDependencies(
    toFormTargets(targets).flatMap((target) => {
      const managed = recipe.databaseTarget;
      if (!managed || ownerKey(target) !== ownerKey(managed.target))
        return [target];
      const modules = target.modules.filter(
        (id) => !managed.modules.some((module) => module === id),
      );
      return modules.length || target.modules.length === 0
        ? [{ ...target, modules }]
        : [];
    }),
    recipe.dependencies,
  );
  if (formTargets === undefined) return undefined;
  const migrated = migrateCafeBindings(
    formTargets,
    new Set(recipe.cafeTargets),
    workspaceModules,
  );
  if (migrated === undefined) return undefined;
  const bindings = [...recipe.bindings, ...migrated.bindings];
  const decoded = Schema.decodeOption(RecipeBuilderFormValues)({
    config,
    ...(databaseTarget ? { databaseTarget } : {}),
    gitEnabled: !recipe.noGit,
    developerExperienceModules: workspaceModules.filter(
      (module) => module !== "workspace-devenv-git",
    ),
    targets: migrated.targets,
    ...(bindings.length ? { bindings } : {}),
    supportSelections: [],
  });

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
    dependencies: searchParams.getAll("dependency"),
    databaseTarget: searchParams.get("database-target") ?? undefined,
    cafeTargets: searchParams.getAll("cafe-target"),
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
  const runtimeDefaults = defaultsForRuntime(
    defaults,
    values.config.runtime._tag,
  );
  const params = new URLSearchParams();
  const previewInput = toRecipePreviewInput(values);
  if (values.databaseTarget) {
    const [databaseTarget] = encodeRecipeTargetSpecs([values.databaseTarget]);
    if (databaseTarget) params.set("database-target", databaseTarget);
  }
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
    .sort()
    .forEach((target) => params.append("target", target));
  values.bindings
    ?.map((binding) => encodeBinding(binding))
    .sort()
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
    .sort()
    .forEach((edge) => params.append("dependency", edge));
  if (values.config.runtime._tag !== "bun") {
    params.set("runtime", values.config.runtime._tag);
    params.set(
      "package-manager",
      values.config.runtime._tag === "deno"
        ? "deno"
        : values.config.runtime.packageManager,
    );
  }
  if (values.config.typescript !== runtimeDefaults.typescript) {
    params.set("typescript", values.config.typescript ?? "6");
  }
  (["monorepo", "lint", "format", "test"] as const).forEach((field) => {
    const value = values.config[field];
    const defaultValue = runtimeDefaults[field];
    if (value !== undefined && value !== defaultValue) params.set(field, value);
  });
  if (!values.gitEnabled) params.set("no-git", "");
  return params;
};
