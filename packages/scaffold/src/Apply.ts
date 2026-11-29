import { MemoryFileSystem } from "@effect-vfs/memory";
/**
 * Executes a decided Plan against a repository and previews a recipe in memory.
 */
import { CatalogReader } from "@repo/catalog/Catalog";
import {
  type Apply,
  ApplyError,
  type ApplyResult,
  MaterializedFile,
  type MaterializedApply,
  type PublicationError,
  type StalePlan,
} from "@repo/domain/Apply";
import type { BlueprintError } from "@repo/domain/Blueprint";
import type { CatalogNotFound } from "@repo/domain/Catalog";
import { PlanError, RepositoryPath, byPath } from "@repo/domain/Plan";
import {
  RecipePreview,
  type RecipePreviewInput,
  type RecipeResolveError,
  RecipeResolveOptions,
} from "@repo/domain/Recipe";
import { StackConfig } from "@repo/domain/StackConfig";
import { Context, Effect, FileSystem, Layer, Path, Schema } from "effect";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import { BlueprintResolver } from "./Blueprint";
import * as applier from "./internal/applier";
import { AtomicWriter } from "./internal/atomicWriter";
import { RepositoryState } from "./internal/repositoryState";
import { Planner } from "./Plan";
import { RecipeResolver } from "./Recipe";

/**
 * Writes the outcomes of a Plan, resolved by its ApplyDecisions, under a
 * repository root.
 *
 * **When to use**
 *
 * Run it after the user has decided every conflict in a Plan. To preview the
 * result without touching the repository, use `Planner.capture` and resolve the captured Plan.
 *
 * **Gotchas**
 *
 * Apply re-checks the repository against the Plan's baseline and fails with
 * `StalePlan` when it changed since planning. Writes are atomic per
 * file, not across the repository, so a failure can leave earlier files
 * written; the result lists every path by outcome.
 */
export class Applier extends Context.Service<
  Applier,
  {
    /** Publish already resolved files against their captured checkout and baseline. */
    readonly publish: (input: {
      readonly resolved: MaterializedApply;
      readonly repositoryRoot: string;
    }) => Effect.Effect<ApplyResult, ApplyError | PublicationError>;
    readonly apply: (input: {
      readonly apply: Apply;
      readonly repositoryRoot: string;
    }) => Effect.Effect<ApplyResult, ApplyError | StalePlan>;
  }
>()("@repo/scaffold/Applier") {
  static readonly layer: Layer.Layer<
    Applier,
    never,
    FileSystem.FileSystem | Path.Path | Digest.Digest
  > = Layer.effect(Applier, applier.makeApplier).pipe(
    Layer.provide(AtomicWriter.layer),
    Layer.provide(RepositoryState.layer),
  );
}

const stackConfigPath = RepositoryPath.make("stack.effect.json");

const StackConfigFromJsonString = Schema.fromJsonString(StackConfig, {
  space: 2,
});

type RecipePreviewError =
  | RecipeResolveError
  | BlueprintError
  | PlanError
  | CatalogNotFound
  | ApplyError
  | StalePlan;

/**
 * Previews the files a recipe would generate in a new repository.
 *
 * **When to use**
 *
 * Show what `create` would write without touching a filesystem, as Recipe
 * Builder does.
 *
 * **Gotchas**
 *
 * The preview uses an empty in-memory repository. Provide `Digest` and
 * `SecureRandom`. Ambiguous capability providers fail.
 */
export class RecipePreviewer extends Context.Service<
  RecipePreviewer,
  {
    readonly preview: (
      input: RecipePreviewInput,
    ) => Effect.Effect<RecipePreview, RecipePreviewError>;
  }
>()("@repo/scaffold/RecipePreviewer") {
  static readonly layer: Layer.Layer<
    RecipePreviewer,
    never,
    CatalogReader | Digest.Digest | SecureRandom.SecureRandom
  > = Layer.effect(
    RecipePreviewer,
    Effect.gen(function* () {
      const recipes = yield* RecipeResolver;
      const blueprints = yield* BlueprintResolver;
      const catalog = yield* CatalogReader;
      const digest = yield* Digest.Digest;
      const random = yield* SecureRandom.SecureRandom;

      const preview = Effect.fn("RecipePreviewer.preview")(function* ({
        recipe,
        config,
      }: RecipePreviewInput) {
        const selection = yield* recipes.resolve(
          recipe,
          RecipeResolveOptions.make({
            config,
            providerStrategy: { _tag: "fail-on-ambiguous" },
          }),
        );
        const blueprint = yield* blueprints.resolve(selection, config);

        const captured = yield* Planner.use((planner) =>
          planner.capture({ blueprint, config, repositoryRoot: "/" }),
        ).pipe(
          Effect.provide(
            Planner.layer.pipe(
              Layer.provide(Layer.succeed(CatalogReader, catalog)),
              Layer.provide(Path.layer),
              Layer.provide(
                Layer.effect(
                  FileSystem.FileSystem,
                  MemoryFileSystem.make.pipe(
                    Effect.mapError(
                      (cause) =>
                        new ApplyError({
                          message: "Could not initialize the recipe preview",
                          cause,
                        }),
                    ),
                  ),
                ),
              ),
            ),
          ),
          Effect.catchTag(
            "CaptureDrift",
            ({ message }) => new PlanError({ message }),
          ),
          Effect.provideService(Digest.Digest, digest),
          Effect.provideService(SecureRandom.SecureRandom, random),
        );
        const applied = yield* captured.resolve([]);

        const encodedConfig = yield* Schema.encodeEffect(
          StackConfigFromJsonString,
        )(config).pipe(
          Effect.mapError(
            (error) =>
              new ApplyError({
                message: "Could not serialize the preview configuration",
                cause: error,
              }),
          ),
        );
        const configContents = `${encodedConfig}\n`;

        return RecipePreview.make({
          command: recipes.renderCreateCommand({ config, selection }),
          selection,
          blueprint,
          files: [
            ...applied.files,
            MaterializedFile.make({
              path: stackConfigPath,
              status: "created",
              contents: configContents,
            }),
          ].sort(byPath),
        });
      });

      return RecipePreviewer.of({ preview });
    }),
  ).pipe(
    Layer.provide(RecipeResolver.layer),
    Layer.provide(BlueprintResolver.layer),
  );
}
