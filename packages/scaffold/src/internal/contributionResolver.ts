import { CatalogReader } from "@repo/catalog/Catalog";
import { type Blueprint, BlueprintNode } from "@repo/domain/Blueprint";
import {
  CAFE_PRESET_MODULE,
  type CatalogNotFound,
  Contribution,
  isCafeAppKind,
  type TargetIdentity,
  type TargetKey,
} from "@repo/domain/Catalog";
import {
  ContributionTokenContext,
  ModuleContribution,
  type NormalizedContributions,
  PlanError,
  type RepositoryPath,
  TargetContribution,
} from "@repo/domain/Plan";
import type { StackConfig } from "@repo/domain/StackConfig";
import { Array as Arr, Context, Effect, Layer } from "effect";
import { RecipeResolver } from "../Recipe";

const resolveContributionTokens = (
  contributions: ReadonlyArray<Contribution>,
  context: ContributionTokenContext,
): ReadonlyArray<Contribution> => {
  const resolveString = (value: string) => context.resolve(value);

  return contributions.flatMap(
    Contribution.match({
      file: (c): ReadonlyArray<Contribution> => {
        const path = resolveString(c.path).trim();
        if (path.length === 0) return [];

        return [
          Contribution.cases.file.make({
            path,
            contents: resolveString(c.contents),
            conflictOnModify: c.conflictOnModify,
          }),
        ];
      },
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
      "ts-call-arg": (c): ReadonlyArray<Contribution> => [
        Contribution.cases["ts-call-arg"].make({
          path: resolveString(c.path),
          targetVariable: c.targetVariable,
          functionName: c.functionName,
          argument: c.argument,
          import: c.import,
        }),
      ],
      "ts-object-field": (c): ReadonlyArray<Contribution> => [
        Contribution.cases["ts-object-field"].make({
          path: resolveString(c.path),
          targetVariable: c.targetVariable,
          functionName: c.functionName,
          field: c.field,
          value: c.value,
          import: c.import,
        }),
      ],
      "jsx-slot": (c): ReadonlyArray<Contribution> => [
        Contribution.cases["jsx-slot"].make({
          path: resolveString(c.path),
          slotId: c.slotId,
          content: c.content,
          import: c.import,
        }),
      ],
    }),
  );
};

const makeContributionResolver = Effect.gen(function* () {
  const catalog = yield* CatalogReader;
  const recipes = yield* RecipeResolver;

  const resolve = Effect.fn("ContributionResolver.resolve")(function* (
    blueprint: Blueprint,
    config: StackConfig,
    locations?: ReadonlyMap<TargetKey, RepositoryPath>,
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
          node.identity.toPath(definition.defaultName),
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
    const cafe = modules.find(
      ({ targetId, moduleId }) =>
        targetId === "." && moduleId === CAFE_PRESET_MODULE,
    );
    const cafePackages = blueprint.edges.flatMap((edge) => {
      if (edge.reason !== "required-target" || edge.from !== cafe?.id)
        return [];
      const identity = identities.get(edge.to);
      return identity && isCafeAppKind(identity.kind)
        ? [{ kind: identity.kind, name: identity.toPackageName() }]
        : [];
    });
    const packageNamesByKind = Array.from(
      Object.entries(Arr.groupBy(cafePackages, ({ kind }) => kind)),
      ([kind, packages]) =>
        [kind, Arr.dedupe(packages.map(({ name }) => name))] as const,
    );
    const ambiguous = packageNamesByKind.find(([, names]) => names.length > 1);
    if (ambiguous)
      return yield* new PlanError({
        message: `CAFE has more than one ${ambiguous[0]} package`,
      });
    const dependencyPackages = Object.fromEntries(
      packageNamesByKind.flatMap(([kind, [name]]) =>
        name ? [[`${CAFE_PRESET_MODULE}/${kind}`, name]] : [],
      ),
    );

    const targetContexts = definitions.map(
      ({ node, definition, targetPath }) => ({
        node,
        definition,
        context: new ContributionTokenContext({
          identity: node.identity.withDefaultName(definition.defaultName),
          targetPath,
          config,
          projectTargets,
          dependencyPackages,
          scaffoldRecipe,
          moduleIds: modules
            .filter((module) => module.targetId === node.id)
            .map((module) => module.moduleId),
        }),
      }),
    );
    const targetContributions = targetContexts.map(
      ({ node, definition, context }) =>
        TargetContribution.make({
          targetKey: node.id,
          contributions: resolveContributionTokens(
            definition.contributions,
            context,
          ),
        }),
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
        catalog.getModule(node.moduleId).pipe(
          Effect.map((moduleDefinition) =>
            ModuleContribution.make({
              targetKey: node.targetId,
              moduleId: node.moduleId,
              contributions: resolveContributionTokens(
                moduleDefinition.contributions,
                context,
              ),
            }),
          ),
        ),
    );

    return { targets: targetContributions, modules: moduleContributions };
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
 */
export class ContributionResolver extends Context.Service<
  ContributionResolver,
  {
    readonly resolve: (
      blueprint: Blueprint,
      config: StackConfig,
      locations?: ReadonlyMap<TargetKey, RepositoryPath>,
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
