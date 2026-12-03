import {
  CatalogIssueCode,
  ModuleDefinition,
  SupportedRuntime,
  TargetDefinition,
  TargetIdentity,
  CatalogSources,
} from "@repo/domain/Catalog";
import { PlanError } from "@repo/domain/Plan";
import {
  AmbiguousRecipeProvider,
  RecipePreview,
  RecipePreviewInput,
} from "@repo/domain/Recipe";
import { Cause, Option, Schema } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";

const CatalogChoice = Schema.Struct({
  title: ModuleDefinition.fields.title,
  description: ModuleDefinition.fields.description,
  value: Schema.String,
  id: ModuleDefinition.fields.id,
  dependencies: ModuleDefinition.fields.dependencies,
  configurationDefaults: ModuleDefinition.fields.configurationDefaults,
  supportedRuntimes: Schema.Array(SupportedRuntime),
});

export const CatalogModule = Schema.Struct({
  supportedRuntimes: ModuleDefinition.fields.supportedRuntimes,
  id: ModuleDefinition.fields.id,
  title: ModuleDefinition.fields.title,
  description: ModuleDefinition.fields.description,
  visibility: Schema.requiredKey(ModuleDefinition.fields.visibility.schema),
  dependencies: ModuleDefinition.fields.dependencies,
  conflictsWith: ModuleDefinition.fields.conflictsWith,
  provides: ModuleDefinition.fields.provides,
  implies: Schema.requiredKey(ModuleDefinition.fields.implies.schema),
  children: Schema.requiredKey(ModuleDefinition.fields.children.schema),
  /** Selected source that supplied the module. */
  source: Schema.optional(Schema.String),
});

export type CatalogModule = typeof CatalogModule.Type;

/** One selected source as the session loaded it. */
const RecipeBuilderCatalogSource = Schema.Struct({
  name: Schema.String,
  sourceUrl: Schema.String,
  /** Sources the document depends on, such as `official`. */
  requires: Schema.Array(Schema.String),
  freshness: Schema.Literals(["current", "cached"]),
  warning: Schema.optional(
    Schema.Struct({
      kind: Schema.Literals(["stale", "persistence"]),
      sourceUrl: Schema.String,
      lastValidatedAt: Schema.Finite,
      message: Schema.String,
    }),
  ),
});

export type RecipeBuilderCatalogSource = typeof RecipeBuilderCatalogSource.Type;

export const RecipeBuilderCatalog = Schema.Struct({
  sources: Schema.Array(RecipeBuilderCatalogSource),
  targets: Schema.Array(
    Schema.Struct({
      kind: TargetDefinition.fields.kind,
      visibility: Schema.optional(TargetDefinition.fields.visibility.schema),
      title: TargetDefinition.fields.title,
      description: TargetDefinition.fields.description,
      defaultName: TargetDefinition.fields.defaultName,
      placement: TargetDefinition.fields.placement,
      supportedRuntimes: TargetDefinition.fields.supportedRuntimes,
      requiredModules: Schema.requiredKey(
        TargetDefinition.fields.requiredModules.schema,
      ),
      /** Selected source that supplied the target. */
      source: Schema.optional(Schema.String),
    }),
  ),
  targetModules: Schema.Array(
    Schema.Struct({
      owner: TargetIdentity,
      modules: Schema.Array(CatalogModule),
    }),
  ),
  configuration: Schema.Struct({
    databases: Schema.Array(
      Schema.Struct({
        ...ModuleDefinition.fields.projectDatabase.schema.fields,
        moduleId: ModuleDefinition.fields.id,
        supportedRuntimes: Schema.Array(SupportedRuntime),
      }),
    ),
    git: Schema.Array(CatalogChoice),
    typescript: Schema.Array(CatalogChoice),
    monorepo: Schema.Array(CatalogChoice),
    lint: Schema.Array(CatalogChoice),
    format: Schema.Array(CatalogChoice),
    test: Schema.Array(CatalogChoice),
    devenv: Schema.Array(CatalogChoice),
    presets: Schema.Array(CatalogChoice),
  }),
});

export type RecipeBuilderCatalog = typeof RecipeBuilderCatalog.Type;

export class RecipeBuilderRpcError extends Schema.TaggedError<RecipeBuilderRpcError>()(
  "RecipeBuilderRpcError",
  {
    message: Schema.String,
    ownershipConflict: PlanError.fields.ownershipConflict,
    blueprint: PlanError.fields.blueprint,
    providerChoice: Schema.optional(AmbiguousRecipeProvider),
    /** The selected source that failed to load, when one did. */
    failedSource: Schema.optional(
      Schema.Struct({ name: Schema.String, sourceUrl: Schema.String }),
    ),
    /** Composition issues across the selected sources. */
    issues: Schema.optional(
      Schema.Array(
        Schema.Struct({ code: CatalogIssueCode, message: Schema.String }),
      ),
    ),
    /** Sources that loaded before composition failed. */
    sources: Schema.optional(Schema.Array(RecipeBuilderCatalogSource)),
    /** Messages along the failure's cause chain, outermost first. */
    causes: Schema.optional(Schema.Array(Schema.String)),
  },
) {}

// `Cause.prettyErrors` turns every cause into an `Error` and cuts cycles.
const chainMessages = (error: Error): ReadonlyArray<string> => {
  const { cause } = error;

  return cause instanceof Error ? [cause.message, ...chainMessages(cause)] : [];
};

/**
 * Messages along the cause chain below `error`, each once, outermost first.
 * The RPC error carries only strings, so the worker sends why with what.
 */
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- Effect prettyErrors normalizes arbitrary failures before walking the Error chain.
export const causeMessages = (error: unknown): ReadonlyArray<string> =>
  Cause.prettyErrors(Cause.fail(error)).flatMap((pretty) =>
    [...new Set([pretty.message, ...chainMessages(pretty)])]
      .slice(1)
      .filter((message) => message.length > 0),
  );

const isOwnershipFailure = Schema.is(
  Schema.Struct({
    _tag: Schema.Literal("PlanError"),
    ownershipConflict: PlanError.fields.ownershipConflict,
    blueprint: PlanError.fields.blueprint,
  }),
);

export const makeRecipeBuilderRpcError = (
  operation: "preview" | "catalog",
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- RPC failure mapping accepts arbitrary causes and decodes the fields it can expose.
  error?: unknown,
) => {
  const base = {
    message: Schema.decodeUnknownOption(
      Schema.Struct({ message: Schema.String }),
    )(error).pipe(
      Option.match({
        onSome: (failure) => failure.message,
        onNone: () =>
          operation === "preview"
            ? "The recipe preview could not be generated."
            : "The recipe catalog could not be loaded.",
      }),
    ),
    causes: causeMessages(error),
  };

  if (Schema.is(AmbiguousRecipeProvider)(error)) {
    return new RecipeBuilderRpcError({ ...base, providerChoice: error });
  }

  if (isOwnershipFailure(error) && error.ownershipConflict) {
    const conflict = { ...base, ownershipConflict: error.ownershipConflict };

    return new RecipeBuilderRpcError(
      error.blueprint ? { ...conflict, blueprint: error.blueprint } : conflict,
    );
  }

  return new RecipeBuilderRpcError(base);
};

export class RecipeBuilderRpc extends RpcGroup.make(
  Rpc.make("preview", {
    payload: { ...RecipePreviewInput.fields, sessionId: Schema.Finite },
    success: RecipePreview,
    error: RecipeBuilderRpcError,
  }),
  Rpc.make("catalog", {
    payload: {
      owners: Schema.Array(TargetIdentity),
      sources: CatalogSources,
      /** Application-supplied URL for the reserved `official` source. */
      officialUrl: Schema.String,
      sessionId: Schema.Finite,
    },
    success: RecipeBuilderCatalog,
    error: RecipeBuilderRpcError,
  }),
) {}
