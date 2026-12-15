/**
 * Build a v1 catalog document from declarations and templates. Trace each
 * contribution or build error back to its source file.
 */
import * as Domain from "@repo/domain/Catalog";
import { catalogIssueLabel, CatalogIssueSubject } from "@repo/domain/Catalog";
import {
  Effect,
  Context,
  Cause,
  Predicate,
  type FileSystem,
  Layer,
  Path,
  Schema,
} from "effect";
import type { CatalogInput } from "./Define";
import * as internal from "./internal/build";

/** A decoded v1 catalog produced by a build or supplied to link Official. */
export type CatalogDocument = Domain.CatalogDocument;

/** A catalog composition diagnostic reported while validating a build. */
export type CatalogIssueCode = Domain.CatalogIssueCode;

export { CatalogIssueSubject };

/** Accept v1 catalog diagnostics and the additional errors raised while publishing. */
export const CatalogBuildIssueCode = Schema.Union([
  Domain.CatalogIssueCode,
  Schema.Literals([
    "invalid-options",
    "missing-template",
    "file-generation-failed",
    "invalid-template",
    "unsupported-capability",
  ]),
]);

/** A decoded {@link CatalogBuildIssueCode} identifying the failed check. */
export type CatalogBuildIssueCode = typeof CatalogBuildIssueCode.Type;

/** One build failure, located by its definition, source file and template. */
export const CatalogBuildIssue = Schema.Struct({
  subject: CatalogIssueSubject,
  code: CatalogBuildIssueCode,
  message: Schema.String,
  sources: Schema.Array(Schema.String),
  template: Schema.optionalKey(Schema.String),
  destination: Schema.optionalKey(Schema.String),
  runtime: Schema.optionalKey(Schema.Literals(["bun", "node", "deno"])),
  cause: Schema.optionalKey(Schema.Unknown),
});

/** A decoded {@link CatalogBuildIssue} with the affected definition and available file locations. */
export type CatalogBuildIssue = typeof CatalogBuildIssue.Type;

const formatIssue = (issue: CatalogBuildIssue): string => {
  const location = [
    ...(issue.destination === undefined
      ? []
      : [catalogIssueLabel(issue.subject), issue.destination]),
    ...(issue.runtime === undefined ? [] : [issue.runtime]),
    ...(issue.sources.length ? [issue.sources.join(", ")] : []),
    ...(issue.template === undefined ? [] : [`template ${issue.template}`]),
  ].join(" ");

  return location ? `${location}: ${issue.message}` : issue.message;
};

/**
 * Read `error.issues` to inspect every reported problem in a failed build.
 * For example, `error.issues.map((issue) => issue.message)` returns the individual messages.
 * Use `error.message` for a summary that includes the available source locations.
 */
export class CatalogBuildError extends Schema.TaggedError<
  CatalogBuildError,
  { readonly brand: unique symbol }
>()("CatalogBuildError", { issues: Schema.Array(CatalogBuildIssue) }) {
  override get message(): string {
    return ["Catalog build failed:", ...this.issues.map(formatIssue)].join(
      "\n  ",
    );
  }
}

/** Decode the location of one template-backed field in a contribution. */
export const TemplateProvenance = Schema.Struct({
  contribution: Schema.Int,
  field: Schema.String,
  contributionPath: Schema.String,
  template: Schema.String,
});

/** The source template for a published field, decoded by {@link TemplateProvenance}. */
export type TemplateProvenance = typeof TemplateProvenance.Type;

/** Where a definition and its template-backed contributions were authored. */
export const DefinitionProvenance = Schema.Struct({
  subject: CatalogIssueSubject,
  source: Schema.String,
  templates: Schema.Array(TemplateProvenance),
});

/** The authoring source and template locations for one definition, decoded by {@link DefinitionProvenance}. */
export type DefinitionProvenance = typeof DefinitionProvenance.Type;

/** Inputs and validation policy for the v1 definition-group builder. */
export type BuildCatalogOptions = {
  readonly catalogId: string;
  /**
   * Directory, as a file URL or absolute path, that every source and template
   * must live in. Reported paths are relative to it, so builds are portable.
   */
  readonly root: URL | string;
  /**
   * `"allow"` publishes Finalize scripts. Consumers still decide whether to
   * run them: the CLI runs a custom catalog's scripts only with consent.
   */
  readonly finalizeScripts?: "reject" | "allow";
  /**
   * Sources this catalog may reference. v1 accepts only the official source;
   * pass its document as `official` so references are checked as the CLI does.
   */
  readonly requires?: ReadonlyArray<"official">;
  /** The official catalog document, used for validation and never embedded. */
  readonly official?: CatalogDocument;
};

/** The published v1 document, its serialized JSON, and separate authoring provenance. */
export type BuildCatalogResult = {
  readonly json: string;
  readonly document: CatalogDocument;
  readonly provenance: ReadonlyArray<DefinitionProvenance>;
};

/**
 * Build a deterministic v1 catalog document from authored definitions.
 *
 * Stages run in order (options and sources, templates, definition shape,
 * references, interpreter capabilities) and the build stops after the first
 * stage that reports issues.
 * @deprecated For new catalogs, use `define` and run the entry with `buildEntry`. Migrate existing groups with `include`.
 */
export const buildCatalog: (
  catalog: CatalogInput,
  options: BuildCatalogOptions,
) => Effect.Effect<
  BuildCatalogResult,
  CatalogBuildError,
  FileSystem.FileSystem | Path.Path
> = Effect.fn("Authoring.buildCatalog")(function* (catalog, options) {
  return yield* internal
    .buildCatalog(catalog, options)
    .pipe(Effect.mapError((issues) => new CatalogBuildError({ issues })));
});

/** Absolute directory containing the entry file, supplied by the loader. */
export class EntryDirectory extends Context.Service<EntryDirectory, string>()(
  "@stack-effect/author/EntryDirectory",
) {}

/**
 * The absolute directory used by template reads and file generators.
 * `BuildRoot.layer(relative)` returns a layer that requires `EntryDirectory` and `Path.Path`.
 * The CLI provides both. Use `BuildRoot.layer(".")` for templates beside the entry or
 * `BuildRoot.layer("..")` for templates in its parent directory.
 * Provide this layer last so publisher layers can use the root during startup.
 */
export class BuildRoot extends Context.Service<BuildRoot, string>()(
  "@stack-effect/author/BuildRoot",
) {
  /** Resolve a directory relative to EntryDirectory. Provide this layer last so publisher layers can read BuildRoot during acquisition. */
  static readonly layer = (
    relative: string,
  ): Layer.Layer<BuildRoot, never, EntryDirectory | Path.Path> =>
    Layer.effect(
      BuildRoot,
      Effect.gen(function* () {
        const path = yield* Path.Path;

        return path.resolve(yield* EntryDirectory, relative);
      }),
    );
}

/** Publication options for a programmatic catalog. */
export type BuildOptions<OE = never, OR = never> = {
  /** By default, sort targets by kind and modules by ID. Use "declaration" to retain the first registration order within each list. */
  readonly order?: "sorted" | "declaration";
  readonly requires?: ReadonlyArray<"official">;
  readonly official?: CatalogDocument | Effect.Effect<CatalogDocument, OE, OR>;
  readonly finalizeScripts?: "allow" | "reject";
};

/** An entry Effect that builds a v1 document with the supplied platform and publisher services. */
export type CatalogProgram<E = never, R = never> = Effect.Effect<
  BuildCatalogResult,
  CatalogBuildError | E,
  FileSystem.FileSystem | Path.Path | BuildRoot | R
>;

const builtCatalog = Schema.Struct({
  json: Schema.String,
  document: Domain.CatalogDocument,
  provenance: Schema.Array(DefinitionProvenance),
});

// A file import erases the publisher's type parameters. Any unsupplied service
// is reported at this boundary when the program runs.
const isEntry = (
  value: unknown,
): value is Effect.Effect<
  unknown,
  unknown,
  EntryDirectory | FileSystem.FileSystem | Path.Path
> => Effect.isEffect(value);

const entryFailure = <E>(entry: string | URL, cause: Cause.Cause<E>) => {
  if (Cause.hasInterruptsOnly(cause)) return Effect.interrupt;
  const error = Cause.squash(cause);

  if (Schema.is(CatalogBuildError)(error)) return Effect.fail(error);

  return Effect.fail(
    new CatalogBuildError({
      issues: [
        {
          subject: { _tag: "document" },
          code: "invalid-options",
          sources: [String(entry)],
          message: Cause.pretty(cause),
          cause: error,
        },
      ],
    }),
  );
};

/** Run the default-exported catalog with EntryDirectory set to the absolute parent of the entry file. */
export const buildEntry: (
  entry: string | URL,
) => Effect.Effect<
  BuildCatalogResult,
  CatalogBuildError,
  FileSystem.FileSystem | Path.Path
> = Effect.fn("Authoring.buildEntry")(
  function* (entry: string | URL) {
    const path = yield* Path.Path;

    const file = Predicate.isString(entry)
      ? path.resolve(entry)
      : yield* path.fromFileUrl(entry);

    const program = yield* Effect.tryPromise({
      try: () =>
        import("jiti").then(({ createJiti }) =>
          createJiti(file, { interopDefault: false, fsCache: false }).import(
            file,
            { default: true },
          ),
        ),
      catch: (cause) => new Cause.UnknownError(cause, String(cause)),
    });

    if (!isEntry(program))
      return yield* Effect.fail("Expected a default-exported catalog Effect");

    // oxlint-disable-next-line effecttsgo/any-unknown-in-error-context -- A dynamically loaded publisher may fail with any value. Convert it to a located issue here.
    const result = yield* Effect.catchCause(program, (cause) =>
      entryFailure(entry, cause),
    ).pipe(Effect.provideService(EntryDirectory, path.dirname(file)));

    if (!Schema.is(builtCatalog)(result))
      return yield* Effect.fail("Expected a catalog build result");

    return result;
  },
  (run, entry) => Effect.catchCause(run, (cause) => entryFailure(entry, cause)),
);
