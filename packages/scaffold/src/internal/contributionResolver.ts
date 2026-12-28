import { CatalogReader } from "@repo/catalog/Catalog";
import { type Blueprint, BlueprintNode } from "@repo/domain/Blueprint";
import {
  type CatalogNotFound,
  Contribution,
  isPackageTargetKind,
  ModuleId,
  type ModuleDefinition,
  type TargetDefinition,
  TargetIdentity,
  TargetKey,
  TargetName,
} from "@repo/domain/Catalog";
import {
  ContributionTokenContext,
  type PackageOwner,
  PlanError,
  type RepositoryPath,
} from "@repo/domain/Plan";
import type { StackConfig } from "@repo/domain/StackConfig";
import {
  Array as Arr,
  Context,
  Effect,
  Layer,
  Option,
  Predicate,
  Schema,
  String as Str,
} from "effect";
import { RecipeResolver } from "../Recipe";
import { CaseInsensitive } from "./packageOwnership";

const TargetContribution = Schema.Struct({
  targetKey: TargetKey,
  contributions: Schema.Array(Contribution),
});

type TargetContribution = typeof TargetContribution.Type;

const ModuleContribution = Schema.Struct({
  targetKey: TargetKey,
  moduleId: ModuleId,
  contributions: Schema.Array(Contribution),
});

type ModuleContribution = typeof ModuleContribution.Type;

type MarkdownSectionContribution =
  (typeof Contribution.cases)["markdown-section"]["Type"];

/**
 * A Blueprint's resolved contributions, kept by the target or module that made
 * them so Plan conflicts can name their contributors.
 *
 * @internal
 */
export type NormalizedContributions = {
  readonly targets: ReadonlyArray<TargetContribution>;
  readonly modules: ReadonlyArray<ModuleContribution>;
  readonly knownMarkdownSections: ReadonlyArray<MarkdownSectionContribution>;
};

const resolveKnownMarkdownSections = (
  definitions: ReadonlyArray<Pick<ModuleDefinition, "contributions">>,
  context: ContributionTokenContext,
  markdownPaths: ReadonlySet<string>,
): NormalizedContributions["knownMarkdownSections"] =>
  definitions.flatMap(({ contributions }) =>
    contributions
      .filter(Contribution.guards["markdown-section"])
      .flatMap((section) => {
        const path = context.resolve(section.path);

        return markdownPaths.has(path)
          ? [{ ...section, path, contents: context.resolve(section.contents) }]
          : [];
      }),
  );

const defaultMarkdownContext = (
  definition: TargetDefinition,
  config: StackConfig,
) => {
  const { kind, defaultName, placement } = definition;
  const packageName = defaultName?.trim() ? defaultName : kind;

  const identity = new TargetIdentity({
    kind,
    name: kind === "package" ? packageName : "",
  });

  return new ContributionTokenContext({
    identity: identity.withDefaultName(defaultName),
    targetPath: identity.toPath(defaultName, placement),
    config,
  });
};

const decodeTargetName = Schema.decodeUnknownOption(TargetName);

const installedMarkdownContext = (
  definition: TargetDefinition,
  owner: PackageOwner,
  fallback: ContributionTokenContext,
) => {
  const { kind, placement } = definition;

  if (kind === "workspace") return [];

  const isPackage = isPackageTargetKind(kind);
  const root = `${placement?.root ?? (isPackage ? "packages" : "apps")}/`;
  const prefix = isPackage ? "@repo/" : `${kind}-`;

  if (!owner.path.startsWith(root)) return [];

  const contextFor = (identity: TargetIdentity) =>
    new ContributionTokenContext({
      identity,
      targetPath: owner.path,
      config: fallback.config,
    });

  if (fallback.identity.toPackageName() === owner.name) {
    return [contextFor(fallback.identity)];
  }

  if (!owner.name.startsWith(prefix)) return [];

  for (const candidate of [
    owner.path.slice(root.length),
    owner.name.slice(prefix.length),
  ]) {
    const name = decodeTargetName(candidate);

    if (Option.isNone(name) || name.value === "") continue;

    const identity = new TargetIdentity({ kind, name: name.value });

    if (identity.toPackageName() === owner.name) return [contextFor(identity)];
  }

  return [];
};

const resolveContributionTokens = (
  contributions: ReadonlyArray<Contribution>,
  context: ContributionTokenContext,
  // Code fields, and an object field's name, stay literal unless a `forEach` repetition needs per-connection names.
  interpretCode = false,
): ReadonlyArray<Contribution> => {
  const resolveString = (value: string) => context.resolve(value);

  const resolveCode = (value: string) =>
    interpretCode ? resolveString(value) : value;

  const resolveImport = <
    I extends {
      readonly moduleSpecifier: string;
      readonly namedImports?: ReadonlyArray<string> | undefined;
      readonly defaultImport?: string | undefined;
      readonly namespaceImport?: string | undefined;
    },
  >(
    spec: I,
  ): I =>
    interpretCode
      ? {
          ...spec,
          moduleSpecifier: resolveString(spec.moduleSpecifier),
          // oxlint-disable-next-line anti-slop/no-conditional-empty-object-spread -- Preserve an omitted namedImports key during resolution.
          ...(spec.namedImports === undefined
            ? {}
            : { namedImports: spec.namedImports.map(resolveString) }),
          // oxlint-disable-next-line anti-slop/no-conditional-empty-object-spread -- Preserve an omitted defaultImport key during resolution.
          ...(spec.defaultImport === undefined
            ? {}
            : { defaultImport: resolveString(spec.defaultImport) }),
          // oxlint-disable-next-line anti-slop/no-conditional-empty-object-spread -- Preserve an omitted namespaceImport key during resolution.
          ...(spec.namespaceImport === undefined
            ? {}
            : { namespaceImport: resolveString(spec.namespaceImport) }),
        }
      : spec;

  return contributions.flatMap(
    Contribution.match({
      file: (c): ReadonlyArray<Contribution> => {
        const path = resolveString(c.path).trim();

        if (path.length === 0) return [];

        return [
          Contribution.cases.file.make({
            path,
            contents: resolveString(c.contents),
            ...("previousContents" in c && {
              previousContents: resolveString(c.previousContents),
            }),
            conflictOnModify: c.conflictOnModify,
            ...("existingOnly" in c && { existingOnly: c.existingOnly }),
            ...("createOnly" in c && { createOnly: c.createOnly }),
          }),
        ];
      },
      "env-example": (c) => [
        Contribution.cases["env-example"].make({
          ...c,
          path: resolveString(c.path),
          value: resolveString(c.value),
          comment: resolveString(c.comment),
        }),
      ],
      "markdown-section": (c): ReadonlyArray<Contribution> => [
        Contribution.cases["markdown-section"].make({
          path: resolveString(c.path),
          title: c.title,
          sectionId: c.sectionId,
          contents: resolveString(c.contents),
        }),
      ],
      "markdown-index": (c): ReadonlyArray<Contribution> => [
        Contribution.cases["markdown-index"].make({
          ...c,
          path: resolveString(c.path),
          contents: resolveString(c.contents),
        }),
      ],
      "pkg-json-entry": (c): ReadonlyArray<Contribution> => {
        const name = resolveString(c.name).trim();

        if (name.length === 0) return [];

        return [
          Contribution.cases["pkg-json-entry"].make({
            path: resolveString(c.path),
            field: c.field,
            name,
            value: resolveString(c.value),
          }),
        ];
      },
      "tsconfig-effect-unstable-apis": (c): ReadonlyArray<Contribution> =>
        context.config.typescriptVersion === "7"
          ? [
              Contribution.cases["tsconfig-effect-unstable-apis"].make({
                path: resolveString(c.path),
                modules: c.modules,
              }),
            ]
          : [],
      "ts-call-arg": (c): ReadonlyArray<Contribution> => [
        Contribution.cases["ts-call-arg"].make({
          path: resolveString(c.path),
          targetVariable: c.targetVariable,
          functionName: c.functionName,
          argument: resolveCode(c.argument),
          ...(c.requiredCall && {
            requiredCall: {
              ...c.requiredCall,
              ...(c.requiredCall.namedImports && {
                namedImports: Object.fromEntries(
                  Object.entries(c.requiredCall.namedImports).map(
                    ([name, from]) => [resolveCode(name), resolveCode(from)],
                  ),
                ),
              }),
              argumentLists: Arr.map(c.requiredCall.argumentLists, (args) =>
                args.map(resolveCode),
              ),
            },
          }),
          ...("allowFollowingArguments" in c && {
            allowFollowingArguments: c.allowFollowingArguments,
          }),
          ...(c.afterArgument !== undefined && {
            afterArgument: resolveCode(c.afterArgument),
          }),
          import: resolveImport(c.import),
        }),
      ],
      "ts-object-field": (c): ReadonlyArray<Contribution> => [
        Contribution.cases["ts-object-field"].make({
          path: resolveString(c.path),
          targetVariable: c.targetVariable,
          functionName: c.functionName,
          field: resolveCode(c.field),
          value: resolveCode(c.value),
          // oxlint-disable-next-line anti-slop/no-conditional-empty-object-spread -- Keep import absent on object edits that need no import.
          ...(c.import === undefined
            ? {}
            : { import: resolveImport(c.import) }),
        }),
      ],
      "jsx-slot": (c): ReadonlyArray<Contribution> => [
        Contribution.cases["jsx-slot"].make({
          path: resolveString(c.path),
          slotId: c.slotId,
          content: resolveCode(c.content),
          // oxlint-disable-next-line anti-slop/no-conditional-empty-object-spread -- Keep import absent on JSX edits that need no import.
          ...(c.import === undefined
            ? {}
            : { import: resolveImport(c.import) }),
        }),
      ],
    }),
  );
};

const identifierWords = (text: string): ReadonlyArray<string> =>
  text
    .split("/")
    .flatMap((segment) => Str.kebabCase(segment.trim()).split("-"));

const markWord = (word: string): string => {
  const head = word.charAt(0);
  const capital = head.toUpperCase();

  // Only a capital that lowercases back to the same letter marks a word.
  return capital !== head && capital.toLowerCase() === head
    ? capital + word.slice(1)
    : `_${word}`;
};

// Only letters, digits and `_`, so the name stays inert in shell commands too.
const encodeIdentifier = (text: string): string =>
  text.replace(
    /[^\p{ID_Continue}]/gu,
    (char) => `_x${char.codePointAt(0)?.toString(16)}_`,
  );

/**
 * A name for a connected target, usable in paths, shell commands, and
 * TypeScript identifiers. Each word of a named target's kebab-case slug is
 * capitalized, or marked with `_` when it has no capital, such as a number:
 * `admin` is `Admin`, `2-shop` is `_2Shop`, and `target-2-shop` is
 * `Target_2Shop`. A character that cannot continue an identifier becomes
 * `_x<hex code point>_`, so `a²` is `A__xb2_`. An unnamed target uses its kind
 * behind a `_`, such as `_ClientReact`; a name only puts `_` before a word
 * without a capital, so it never matches a sibling named after that kind.
 * Names can still match ignoring case (`a-b-c` and `abc`), which Plan rejects.
 */
const connectionIdentifier = (identity: TargetIdentity): string => {
  const name = encodeIdentifier(
    identifierWords(identity.hasExplicitName() ? identity.name : identity.kind)
      .map(markWord)
      .join(""),
  );

  return identity.hasExplicitName() ? name : `_${name}`;
};

// Repetitions often name files, which collide on case-insensitive filesystems.
const assertDistinctConnections = Effect.fnUntraced(function* (
  role: string,
  connections: ReadonlyArray<TargetIdentity>,
) {
  const collision = Arr.findFirst(connections, (connection, index) =>
    Arr.findFirst(connections.slice(index + 1), (other) =>
      CaseInsensitive(
        connectionIdentifier(connection),
        connectionIdentifier(other),
      ),
    ).pipe(Option.map((other) => [connection, other] as const)),
  );

  if (Option.isSome(collision)) {
    const [connection, other] = collision.value;

    return yield* new PlanError({
      message: `Dependency role ${role} connects ${connection.toKey()} and ${other.toKey()}, whose connection identifiers ${connectionIdentifier(connection)} and ${connectionIdentifier(other)} match ignoring case.`,
    });
  }
});

/** Resolves a module's contributions, repeating `forEach` ones per connected target. */
const resolveModuleContributions = (
  definition: ModuleDefinition,
  context: ContributionTokenContext,
  roleTargets: ReadonlyMap<string, ReadonlyArray<TargetIdentity>> | undefined,
  hasDependencyModule: (role: string, id: ModuleId) => boolean,
): ReadonlyArray<Contribution> =>
  definition.contributions.flatMap((contribution) => {
    if (
      contribution.when !== undefined &&
      !context.matchesCondition(contribution.when)
    )
      return [];

    if (
      Contribution.guards["env-example"](contribution) &&
      contribution.whenDependency &&
      !hasDependencyModule(
        contribution.whenDependency.role,
        contribution.whenDependency.moduleId,
      )
    )
      return [];

    const role = contribution.forEach;

    if (role === undefined)
      return resolveContributionTokens([contribution], context);

    return (roleTargets?.get(role) ?? []).flatMap((connection) =>
      resolveContributionTokens(
        [contribution],
        new ContributionTokenContext({
          identity: context.identity,
          targetPath: context.targetPath,
          config: context.config,
          moduleIds: context.moduleIds,
          scaffoldRecipe: context.scaffoldRecipe,
          projectTargets: context.projectTargets,
          dependencyPackages: {
            ...context.dependencyPackages,
            [`${definition.id}/${role}`]: connection.toPackageName(),
          },
          connectionIdentifier: connectionIdentifier(connection),
        }),
        true,
      ),
    );
  });

const makeContributionResolver = Effect.gen(function* () {
  const catalog = yield* CatalogReader;
  const recipes = yield* RecipeResolver;

  const resolve = Effect.fn("ContributionResolver.resolve")(function* (
    blueprint: Blueprint,
    config: StackConfig,
    locations?: ReadonlyMap<TargetKey, RepositoryPath>,
    installedOwners: ReadonlyArray<PackageOwner> = [],
  ) {
    const targets = blueprint.nodes.filter(BlueprintNode.guards.target);

    const modules = blueprint.nodes.filter(
      BlueprintNode.guards["attached-module"],
    );

    const definitions = yield* Effect.forEach(targets, (node) =>
      Effect.map(catalog.getTarget(node.identity.kind), (definition) => ({
        node,
        definition,
        targetPath:
          locations?.get(node.id) ??
          node.identity.toPath(definition.defaultName, definition.placement),
      })),
    );

    const projectTargets = definitions.map(
      ({ node, definition, targetPath }) => ({
        identity: node.identity.withDefaultName(definition.defaultName),
        targetPath,
        description: definition.description,
      }),
    );

    // Explicit resolved targets preserve the initial provider choices in the recipe.
    const scaffoldRecipe = recipes.renderCreateCommand({
      config,
      selection: {
        // oxlint-disable-next-line anti-slop/no-conditional-empty-object-spread -- Selection.bindings is an exact optional key.
        ...(blueprint.bindings ? { bindings: blueprint.bindings } : {}),
        targets: targets.map((node) => ({
          identity: node.identity,
          modules: modules
            .filter((module) => module.targetId === node.id)
            .map((module) => ({ id: module.moduleId })),
        })),
      },
    });

    const identities = new Map<string, TargetIdentity>(
      definitions.map(({ node, definition }) => [
        node.id,
        node.identity.withDefaultName(definition.defaultName),
      ]),
    );

    const modulesById = new Map<string, (typeof modules)[number]>(
      modules.map((module) => [module.id, module]),
    );

    const moduleDefinitions = new Map<string, ModuleDefinition>(
      yield* Effect.forEach(modules, (node) =>
        Effect.map(
          catalog.getModule(node.moduleId),
          (definition) => [node.id, definition] as const,
        ),
      ),
    );

    // Targets each module reaches through a named role, in Blueprint edge order.
    const roleTargets = new Map<string, Map<string, Array<TargetIdentity>>>();

    for (const edge of blueprint.edges) {
      if (edge.reason !== "required-target" || edge.role === undefined)
        continue;
      const dependency = identities.get(edge.to);

      if (!modulesById.has(edge.from) || dependency === undefined) continue;

      const roles =
        roleTargets.get(edge.from) ?? new Map<string, Array<TargetIdentity>>();

      roles.set(edge.role, [...(roles.get(edge.role) ?? []), dependency]);
      roleTargets.set(edge.from, roles);
    }

    const repeatsFor = (moduleNodeId: string, role: string) =>
      moduleDefinitions
        .get(moduleNodeId)
        ?.dependencies.some(
          (dependency) =>
            Predicate.isTagged(dependency, "required-target") &&
            dependency.role === role &&
            dependency.cardinality === "many",
        ) ?? false;

    const packagesByOwner = new Map<string, Record<string, string>>();

    for (const [moduleNodeId, roles] of roleTargets) {
      const requester = modulesById.get(moduleNodeId);

      if (requester === undefined) continue;

      for (const [role, dependencies] of roles) {
        const key = `${requester.moduleId}/${role}`;

        // A many-target role resolves its package once per `forEach` repetition.
        if (repeatsFor(moduleNodeId, role)) {
          yield* assertDistinctConnections(
            `${key} on ${requester.targetId}`,
            dependencies,
          );
          continue;
        }

        const [dependency, ...others] = dependencies;

        if (dependency === undefined) continue;

        if (others.length > 0)
          return yield* new PlanError({
            message: `Dependency role ${key} on ${requester.targetId} resolves to multiple targets.`,
          });
        const packages = packagesByOwner.get(requester.targetId) ?? {};
        packages[key] = dependency.toPackageName();
        packagesByOwner.set(requester.targetId, packages);
      }
    }

    const contextFor = (
      { node, definition, targetPath }: (typeof definitions)[number],
      index: ContributionTokenContext["projectTargets"],
    ) =>
      new ContributionTokenContext({
        identity: node.identity.withDefaultName(definition.defaultName),
        targetPath,
        config,
        projectTargets: index,
        dependencyPackages: packagesByOwner.get(node.id) ?? {},
        scaffoldRecipe,
        moduleIds: modules.flatMap((module) =>
          module.targetId === node.id ? [module.moduleId] : [],
        ),
      });

    const targetContexts = definitions.map((target) => ({
      ...target,
      context: contextFor(target, projectTargets),
    }));

    const matchesDependency = (from: string) => (role: string, id: ModuleId) =>
      blueprint.edges.some(
        (edge) =>
          edge.from === from &&
          edge.reason === "required-target" &&
          edge.role === role &&
          modulesById.has(`${edge.to}#${id}`),
      );

    // A validated Blueprint has exactly one target per module.
    const attachedModules = modules.flatMap((node) =>
      targetContexts
        .filter((target) => target.node.id === node.targetId)
        .map(({ context }) => ({ node, context })),
    );

    const moduleContributions = yield* Effect.forEach(
      attachedModules,
      ({ node, context }) =>
        Effect.map(catalog.getModule(node.moduleId), (definition) =>
          ModuleContribution.make({
            targetKey: node.targetId,
            moduleId: node.moduleId,
            contributions: resolveModuleContributions(
              definition,
              context,
              roleTargets.get(node.id),
              matchesDependency(node.id),
            ),
          }),
        ),
    );

    const resolveTarget = ({
      node,
      definition,
      context,
    }: (typeof targetContexts)[number]) =>
      TargetContribution.make({
        targetKey: node.id,
        contributions: resolveContributionTokens(
          definition.contributions.filter(
            ({ when }) => when === undefined || context.matchesCondition(when),
          ),
          context,
        ),
      });

    const resolvedTargets = targetContexts.map((source) => ({
      source,
      resolved: resolveTarget(source),
    }));

    const examples = new Set(
      [
        ...resolvedTargets.map(({ resolved }) => resolved),
        ...moduleContributions,
      ].flatMap(({ contributions }) =>
        contributions
          .filter(Contribution.guards["env-example"])
          .map((entry) => entry.path),
      ),
    );

    // The workspace README describes the initial recipe. Link only examples that recipe emits.
    const indexedTargets = projectTargets.map((target) => ({
      ...target,
      hasEnvExample: examples.has(`${target.targetPath}/.env.example`),
    }));

    const targetContributions = resolvedTargets.map(({ source, resolved }) =>
      source.node.identity.kind === "workspace"
        ? resolveTarget({
            ...source,
            context: contextFor(source, indexedTargets),
          })
        : resolved,
    );

    const markdownPaths = new Set(
      [...targetContributions, ...moduleContributions].flatMap(
        ({ contributions }) =>
          contributions
            .filter(Contribution.guards["markdown-section"])
            .map(({ path }) => path),
      ),
    );

    const contextsByKind = Map.groupBy(
      targetContexts,
      ({ definition }) => definition.kind,
    );

    const knownMarkdownSections =
      markdownPaths.size === 0
        ? []
        : yield* Effect.forEach(
            catalog.getTargetKinds(),
            Effect.fnUntraced(function* (kind) {
              const selected = contextsByKind.get(kind);

              const definition =
                selected?.[0]?.definition ?? (yield* catalog.getTarget(kind));

              const supported = yield* catalog.getSupportedModules(kind);

              const fallback = defaultMarkdownContext(definition, config);

              const contexts = [
                ...(selected?.map(({ context }) => context) ?? [fallback]),
                ...installedOwners.flatMap((owner) =>
                  installedMarkdownContext(definition, owner, fallback),
                ),
              ];

              return contexts.flatMap((context) =>
                resolveKnownMarkdownSections(
                  [definition, ...supported],
                  context,
                  markdownPaths,
                ),
              );
            }),
          );

    return {
      targets: targetContributions,
      modules: moduleContributions,
      knownMarkdownSections: knownMarkdownSections.flat(),
    };
  });

  return { resolve };
});

/**
 * Resolves a Blueprint's contributions, grouped by target and module.
 *
 * **When to use**
 *
 * Inspect what a Blueprint would contribute without planning against a
 * repository, such as when authoring catalog modules. `Planner` uses it
 * to build Plans.
 *
 * **Gotchas**
 *
 * File contributions whose path resolves to an empty string are dropped.
 *
 * @internal
 */
export class ContributionResolver extends Context.Service<
  ContributionResolver,
  {
    readonly resolve: (
      blueprint: Blueprint,
      config: StackConfig,
      locations?: ReadonlyMap<TargetKey, RepositoryPath>,
      installedOwners?: ReadonlyArray<PackageOwner>,
    ) => Effect.Effect<NormalizedContributions, CatalogNotFound | PlanError>;
  }
>()("@repo/scaffold/ContributionResolver") {
  static readonly layer: Layer.Layer<
    ContributionResolver,
    never,
    CatalogReader
  > = Layer.effect(ContributionResolver, makeContributionResolver).pipe(
    Layer.provide(RecipeResolver.layer),
  );
}
