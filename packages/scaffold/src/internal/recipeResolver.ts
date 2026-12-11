import { CatalogReader, workspaceToolDefault } from "@repo/catalog/Catalog";
import {
  bindModuleDependencyTarget,
  defaultSupportedRuntimes,
  LABS_CATALOG_URL,
  type ModuleCapability,
  ModuleCategory,
  type ModuleDefinition,
  ModuleDependency,
  ModuleId,
  TargetIdentity,
  TargetKind,
} from "@repo/domain/Catalog";
import {
  AmbiguousRecipeProvider,
  encodeRecipeTargetSpecs,
  InvalidRecipeProvider,
  InvalidRecipeSpec,
  mergeRecipeTargets,
  MissingRecipeProvider,
  type ParsedRecipeTarget,
  type RecipeProviderStrategy,
  type RecipeResolveOptions,
  type RecipeSpec,
  type RecipeTargetSpec,
} from "@repo/domain/Recipe";
import {
  dependencyBindingFor,
  DependencyBinding,
  type Selection,
} from "@repo/domain/Selection";
import {
  defaultsForRuntime,
  type RuntimeName,
  type StackConfig,
  StackConfigDefaults,
  TelemetrySignal,
  toTypeScriptModuleId,
  toWorkspaceModuleId,
} from "@repo/domain/StackConfig";
import { Array as Arr, Effect, Option, Order, Predicate, Schema } from "effect";

const encodeBinding = Schema.encodeSync(
  Schema.fromJsonString(DependencyBinding),
);

const CREATE_COMMAND = {
  bun: "bunx stack-effect@latest",
  deno: "deno run -A npm:stack-effect@latest",
  node: "npx stack-effect@latest",
} satisfies Record<RuntimeName, string>;

const quoteShellArg = (value: string) =>
  /^[A-Za-z0-9_./:,@+-]+$/.test(value)
    ? value
    : `'${value.replaceAll("'", "'\\''")}'`;

const configPackageManager = (
  runtime: StackConfig["runtime"],
): "bun" | "deno" | "pnpm" | "npm" =>
  Predicate.isTagged(runtime, "node") ? runtime.packageManager : runtime._tag;

const resolveTargetIdentity = Effect.fnUntraced(function* (
  catalog: CatalogReader["Service"],
  config: StackConfig,
  identity: TargetIdentity,
) {
  if (identity.kind === "workspace") {
    return new TargetIdentity({
      kind: TargetKind.make("workspace"),
      name: config.name,
    });
  }

  if (identity.hasExplicitName()) return identity.withDefaultName();

  const targetDefinition = yield* catalog.getTarget(identity.kind).pipe(
    Effect.mapError(
      () =>
        new InvalidRecipeSpec({
          issues: [
            {
              path: ["targets", "target", "kind"],
              message: `Unknown target kind "${identity.kind}".`,
            },
          ],
        }),
    ),
  );

  if (targetDefinition.defaultName !== undefined)
    return identity.withDefaultName(targetDefinition.defaultName);

  return yield* new InvalidRecipeSpec({
    issues: [
      {
        path: ["targets", "target", "name"],
        message: `Target kind "${identity.kind}" does not define a default name. Provide an explicit target name.`,
      },
    ],
  });
});

const supportsRuntime = (definition: ModuleDefinition, config: StackConfig) =>
  (definition.supportedRuntimes ?? defaultSupportedRuntimes).includes(
    config.runtimeName,
  );

type ProviderRequirement = {
  requestingModuleId: ModuleId;
  target: TargetIdentity;
  capability: ModuleCapability;
};

const toProviderCandidates = (candidates: ReadonlyArray<ModuleDefinition>) =>
  candidates.map(({ id, title, description }) => ({
    moduleId: id,
    title,
    description,
  }));

/** Every module needing one capability on one target, sorted by id. */
type ProviderGroup = {
  requestingModuleIds: Arr.NonEmptyReadonlyArray<ModuleId>;
  target: TargetIdentity;
  capability: ModuleCapability;
};

const chooseProvider = Effect.fnUntraced(function* (
  strategy: RecipeProviderStrategy,
  requirement: ProviderGroup,
  candidates: ReadonlyArray<ModuleDefinition>,
  defaultName: string | undefined,
) {
  const [first, ...others] = candidates;

  if (first === undefined) {
    return yield* new MissingRecipeProvider(requirement);
  }

  const named = Predicate.isTagged(strategy, "explicit")
    ? strategy.providers.find(
        (provider) =>
          provider.target.matchesReference(requirement.target, defaultName) &&
          provider.capability === requirement.capability,
      )
    : undefined;

  if (named !== undefined) {
    if (candidates.some(({ id }) => id === named.moduleId)) {
      return named.moduleId;
    }

    return yield* new InvalidRecipeProvider({
      ...requirement,
      moduleId: named.moduleId,
      providers: toProviderCandidates(candidates),
    });
  }

  if (others.length === 0 || Predicate.isTagged(strategy, "first-provider")) {
    return first.id;
  }

  return yield* new AmbiguousRecipeProvider({
    ...requirement,
    providers: toProviderCandidates(candidates),
  });
});

const selectionTargetToRecipeTargetSpec = (
  target: Selection["targets"][number],
): RecipeTargetSpec => ({
  target: target.identity,
  modules: target.modules.map((moduleSelection) => moduleSelection.id),
});

const selectionIncludesWorkspaceModule = (
  selection: Selection,
  moduleId: string,
) =>
  selection.targets.some(
    (target) =>
      target.identity.kind === "workspace" &&
      target.modules.some((moduleSelection) => moduleSelection.id === moduleId),
  );

const renderChangedFlag = (
  flag: string,
  value: string | undefined,
  defaultValue: string,
) =>
  value === undefined || value === defaultValue
    ? []
    : [flag, quoteShellArg(value)];

/** @internal */
export const make = Effect.gen(function* () {
  const catalog = yield* CatalogReader;
  const defaults = yield* StackConfigDefaults;

  const configuredModules = (config: StackConfig) => {
    const workspace = new TargetIdentity({
      kind: TargetKind.make("workspace"),
      name: config.name,
    });

    const options = [
      ["typescript", config.typescriptVersion, "tool"],
      ["monorepo", config.monorepo, "tool"],
      ["lint", config.lint, "lint"],
      ["format", config.format, "format"],
      ["test", config.test, "tool"],
    ] as const;

    return Arr.dedupe(
      options.flatMap(([category, value, legacyCategory]) => {
        if (!value) return [];

        const choice = catalog
          .getModules({ category: ModuleCategory.make(category) })
          .find(
            (module) =>
              module.configurationValue === value &&
              module.supportedOn.some((rule) => workspace.matches(rule)),
          );

        if (choice) return [choice.id];

        if (category === "typescript") {
          return config.usesOfficialCatalog
            ? [ModuleId.make(toTypeScriptModuleId(config.typescriptVersion))]
            : [];
        }

        return [ModuleId.make(toWorkspaceModuleId(legacyCategory, value))];
      }),
    );
  };

  const requireCustomWorkspace = Effect.fnUntraced(function* (
    config: StackConfig,
  ) {
    if (config.usesOfficialCatalog) return;

    const hasWorkspace = yield* catalog
      .getTarget(TargetKind.make("workspace"))
      .pipe(
        Effect.as(true),
        Effect.orElseSucceed(() => false),
      );

    const missingModules = yield* Effect.filter(
      configuredModules(config),
      (id) =>
        catalog.getModule(id).pipe(
          Effect.as(false),
          Effect.orElseSucceed(() => true),
        ),
    );

    const issues = [
      ...(hasWorkspace
        ? []
        : [
            {
              path: ["catalogs"],
              message: `The selected catalogs (${config.catalogSources.map((source) => source.name).join(", ")}) provide no workspace target.`,
            },
          ]),
      ...missingModules.map((id) => ({
        path: ["config"],
        message: `Workspace tool module "${id}" is not provided by the selected catalogs.`,
      })),
    ];

    if (issues.length > 0) return yield* new InvalidRecipeSpec({ issues });
  });

  const findModule = (moduleId: ModuleId) =>
    catalog.getModule(moduleId).pipe(Effect.option);

  const targetRequiredModules = (identity: TargetIdentity) =>
    catalog.getTarget(identity.kind).pipe(
      Effect.map((definition) => definition.requiredModules ?? []),
      Effect.orElseSucceed((): ReadonlyArray<ModuleId> => []),
    );

  const providesCapability = (
    moduleId: ModuleId,
    capability: ModuleCapability,
  ) =>
    findModule(moduleId).pipe(
      Effect.map((definition) =>
        Option.exists(definition, ({ provides }) =>
          (provides ?? []).includes(capability),
        ),
      ),
    );

  // Adds a provider for each required capability the recipe leaves unmet,
  // walking the modules Blueprint would attach until nothing changes. Unknown
  // modules and targets are skipped here so Blueprint reports them.
  const addCapabilityProviders = Effect.fnUntraced(function* (
    targets: ReadonlyArray<ParsedRecipeTarget>,
    options: RecipeResolveOptions,
    requestedIdentities: ReadonlyMap<string, TargetIdentity>,
    bindings: ReadonlyArray<DependencyBinding>,
  ) {
    const selected = targets.map(({ target, modules }) => ({
      target,
      requested: requestedIdentities.get(target.toKey()) ?? target,
      modules: [...modules],
    }));

    const findSelected = (identity: TargetIdentity) =>
      selected.find(({ target }) => target.toKey() === identity.toKey());

    const resolveReference = Effect.fnUntraced(function* (
      reference: TargetIdentity,
    ) {
      if (reference.hasExplicitName() || reference.kind === "workspace")
        return reference.withDefaultName();

      const definition = yield* catalog
        .getTarget(reference.kind)
        .pipe(Effect.option);

      return reference.withDefaultName(
        Option.getOrUndefined(definition)?.defaultName,
      );
    });

    // Each target's modules Blueprint attaches, in the order the walk reaches them.
    const attached = new Map<string, Array<ModuleId>>();
    const pending: Array<{ target: TargetIdentity; moduleId: ModuleId }> = [];
    const requirements: Array<ProviderRequirement> = [];

    const enqueueTarget = Effect.fnUntraced(function* (
      target: TargetIdentity,
      modules: ReadonlyArray<ModuleId>,
    ) {
      const required = yield* targetRequiredModules(target);
      pending.push(
        ...[...modules, ...required].map((moduleId) => ({ target, moduleId })),
      );
    });

    yield* Effect.forEach(
      selected,
      ({ target, modules }) => enqueueTarget(target, modules),
      { discard: true },
    );

    const selectProvider = Effect.fnUntraced(function* (
      target: TargetIdentity,
      providerId: ModuleId,
      requested: TargetIdentity,
    ) {
      const dependencyTarget = findSelected(target);

      if (dependencyTarget === undefined) {
        selected.push({
          target,
          requested,
          modules: [providerId],
        });
        yield* enqueueTarget(target, [providerId]);
      } else if (!dependencyTarget.modules.includes(providerId)) {
        dependencyTarget.modules.push(providerId);
        pending.push({ target, moduleId: providerId });
      }
    });

    // Follows hard dependencies only; capability requirements wait until every
    // module Blueprint attaches so far is known.
    const visitPending = Effect.fnUntraced(function* () {
      for (
        let next = pending.shift();
        next !== undefined;
        next = pending.shift()
      ) {
        const placed = yield* resolveReference(next.target);
        const targetKey = placed.toKey();
        const attachedOnTarget = attached.get(targetKey) ?? [];

        if (attachedOnTarget.includes(next.moduleId)) continue;
        attached.set(targetKey, [...attachedOnTarget, next.moduleId]);

        const definition = yield* findModule(next.moduleId);

        if (Option.isNone(definition)) continue;

        const requester = { ...next, target: placed };
        const { dependencies } = definition.value;

        const targetFor = (reference: (typeof dependencies)[number]) => {
          const fallback = bindModuleDependencyTarget(
            requester.target,
            Predicate.isTagged(reference, "required-target")
              ? reference.identity
              : reference.target,
          );

          return (
            dependencyBindingFor(
              bindings,
              {
                owner: requester.target,
                moduleId: Predicate.isTagged(reference, "required-module")
                  ? (reference.bindingModule ?? requester.moduleId)
                  : requester.moduleId,
                role: reference.role,
              },
              fallback,
            )?.target ?? fallback
          );
        };

        pending.push(
          ...dependencies
            .filter(ModuleDependency.guards["required-module"])
            .map((dependency) => ({
              target: targetFor(dependency),
              moduleId: dependency.moduleId,
            })),
        );
        requirements.push(
          ...dependencies
            .filter(ModuleDependency.guards["required-capability"])
            .map((dependency) => ({
              requestingModuleId: requester.moduleId,
              target: targetFor(dependency),
              capability: dependency.capability,
            })),
        );
      }
    });

    yield* visitPending();

    for (
      let requirement = requirements.shift();
      requirement !== undefined;
      requirement = requirements.shift()
    ) {
      const { capability } = requirement;
      const target = yield* resolveReference(requirement.target);

      // Blueprint binds one provider per target and capability, so decide once
      // for every queued requester, whatever order the recipe listed them in.
      const sameNeed = yield* Effect.filter(requirements, (other) =>
        Effect.map(
          resolveReference(other.target),
          (placed) =>
            other.capability === capability &&
            placed.toKey() === target.toKey(),
        ),
      );

      requirements.splice(
        0,
        requirements.length,
        ...requirements.filter((other) => !sameNeed.includes(other)),
      );

      const requestingModuleIds = Arr.sort(
        Arr.dedupe(
          Arr.prepend(
            sameNeed.map((other) => other.requestingModuleId),
            requirement.requestingModuleId,
          ),
        ),
        Order.String,
      );

      const referenceable = catalog.getCapabilityProviders({
        capability,
        target,
        requestingModuleIds,
      });

      const definition = yield* catalog
        .getTarget(target.kind)
        .pipe(Effect.option);

      const defaultName = Option.getOrUndefined(definition)?.defaultName;

      // Several selected providers stay for Blueprint to reject.
      const selectedProviders = yield* Effect.filter(
        findSelected(target)?.modules ?? [],
        (moduleId) => providesCapability(moduleId, capability),
      );

      if (selectedProviders.length > 0) continue;

      // Blueprint finds providers in the Selection, so a hard dependency that
      // already provides the capability is written there, even one a requester
      // cannot reference, so Blueprint names it instead of adding a second.
      const hardProvider = yield* Effect.findFirst(
        attached.get(target.toKey()) ?? [],
        (moduleId) => providesCapability(moduleId, capability),
      );

      const providerId = Option.isSome(hardProvider)
        ? hardProvider.value
        : yield* chooseProvider(
            options.providerStrategy,
            { requestingModuleIds, target, capability },
            referenceable.filter((candidate) =>
              supportsRuntime(candidate, options.config),
            ),
            defaultName,
          );

      yield* selectProvider(
        target,
        providerId,
        requirement.target.withDefaultName(),
      );
      yield* visitPending();
    }

    return selected;
  });

  const resolve = Effect.fn("RecipeResolver.resolve")(function* (
    recipe: RecipeSpec,
    options: RecipeResolveOptions,
  ) {
    yield* requireCustomWorkspace(options.config);

    const recipeTargets = yield* Effect.forEach(recipe.targets, (target) =>
      resolveTargetIdentity(catalog, options.config, target.target).pipe(
        Effect.map((identity) => ({
          target: identity,
          requested: target.target.hasExplicitName()
            ? identity
            : target.target.withDefaultName(),
          modules: target.modules,
        })),
      ),
    );

    const targets = [
      {
        target: new TargetIdentity({
          kind: TargetKind.make("workspace"),
          name: options.config.name,
        }),
        modules: configuredModules(options.config),
      },
      ...recipeTargets,
    ];

    const requestedIdentities = new Map(
      recipeTargets
        .filter(({ target }) => target.kind !== "workspace")
        .map(({ target, requested }) => [target.toKey(), requested]),
    );

    const bindings = yield* Effect.forEach(recipe.bindings ?? [], (binding) =>
      Effect.map(
        resolveTargetIdentity(catalog, options.config, binding.owner),
        (owner) => ({
          ...binding,
          owner,
        }),
      ),
    );

    const resolved = yield* addCapabilityProviders(
      mergeRecipeTargets(targets),
      options,
      requestedIdentities,
      bindings,
    );

    const selectionTargets = resolved.map(({ requested, modules }) => ({
      identity: requested,
      modules: modules.map((id) => ({ id })),
    }));

    return bindings.length
      ? { bindings, targets: selectionTargets }
      : { targets: selectionTargets };
  });

  const renderCreateCommand = ({
    config,
    selection,
  }: {
    config: StackConfig;
    selection: Selection;
  }) => {
    const packageManager = configPackageManager(config.runtime);
    const official = config.usesOfficialCatalog;
    const legacy = defaultsForRuntime(defaults, config.runtime._tag);

    const catalogDefault = (field: keyof typeof legacy) =>
      workspaceToolDefault(
        catalog,
        config.runtime._tag,
        field,
        official || field === "typescript" ? legacy[field] : undefined,
      );

    const toolFlags = (field: "monorepo" | "lint" | "format" | "test") =>
      renderChangedFlag(
        `--${field}`,
        config[field] ?? "",
        catalogDefault(field) ?? "",
      );

    const typescriptDefault = catalogDefault("typescript");
    const configModuleIds = new Set(configuredModules(config));

    const targetSpecs = selection.targets.flatMap(
      (target): Array<RecipeTargetSpec> => {
        if (target.identity.kind !== "workspace") {
          return [selectionTargetToRecipeTargetSpec(target)];
        }

        const modules = target.modules.filter(
          (module) =>
            !configModuleIds.has(module.id) &&
            module.id !== "workspace-devenv-git",
        );

        return modules.length === 0
          ? []
          : [
              {
                target: target.identity,
                modules: modules.map((module) => module.id),
              },
            ];
      },
    );

    const targetFlags = encodeRecipeTargetSpecs(targetSpecs).flatMap(
      (target) => ["--target", quoteShellArg(target)],
    );

    const telemetry = config.telemetrySignals;

    return [
      CREATE_COMMAND[config.runtime._tag],
      "create",
      quoteShellArg(config.name),
      ...(config.catalogs ?? []).flatMap((source) => [
        "--catalog",
        // Only the production Labs URL matches the CLI's `labs` shorthand; previews keep their URL.
        "url" in source &&
        !(source.name === "labs" && source.url === LABS_CATALOG_URL)
          ? quoteShellArg(`${source.name}=${source.url}`)
          : source.name,
      ]),
      ...TelemetrySignal.literals.flatMap((signal) =>
        telemetry[signal] ? ["--telemetry", signal] : [],
      ),
      ...targetFlags,
      ...(selection.bindings ?? []).flatMap((binding) => [
        "--bind-target",
        quoteShellArg(encodeBinding(binding)),
      ]),
      ...(config.runtime._tag === defaults.runtime._tag
        ? []
        : ["--runtime", config.runtime._tag]),
      ...(packageManager === defaults.packageManagerName
        ? []
        : ["--package-manager", packageManager]),
      ...renderChangedFlag(
        "--typescript",
        config.typescriptVersion,
        typescriptDefault === "6" || typescriptDefault === "7"
          ? typescriptDefault
          : legacy.typescript,
      ),
      ...toolFlags("monorepo"),
      ...toolFlags("lint"),
      ...toolFlags("format"),
      ...toolFlags("test"),
      ...(!official ||
      selectionIncludesWorkspaceModule(selection, "workspace-devenv-git")
        ? []
        : ["--no-git"]),
    ].join(" ");
  };

  const resolveTarget = Effect.fn("RecipeResolver.resolveTarget")(
    (identity: TargetIdentity, config: StackConfig) =>
      resolveTargetIdentity(catalog, config, identity),
  );

  return { resolve, resolveTarget, renderCreateCommand };
});
