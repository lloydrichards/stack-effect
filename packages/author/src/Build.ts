/**
 * {@link buildEntry} runs a catalog entry and returns v1 JSON for publication.
 * The entry uses {@link BuildRoot} to locate its templates. A successful build
 * reports their paths in `provenance`. A failed build lists the problems in
 * `CatalogBuildError.issues`.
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

/**
 * A decoded v1 catalog with its ID, required capabilities, targets, modules,
 * and optional source requirements. A build returns this value as `document`.
 * An extension can pass the document from an Official build as `official`.
 */
export type CatalogDocument = Domain.CatalogDocument;

/**
 * A code for a problem in a catalog definition or its relationships, such
 * as `duplicate-id` or `missing-reference`. {@link CatalogBuildIssueCode}
 * also covers failures while loading entries and rendering files.
 */
export type CatalogIssueCode = Domain.CatalogIssueCode;

export {
  /**
   * The schema and decoded type for the subject of a diagnostic or provenance
   * record. The `_tag` identifies a `module` by `id`, a `target` by `kind`, or
   * the whole `document` without an ID.
   */
  CatalogIssueSubject,
};

/**
 * Accepts the codes in {@link CatalogIssueCode} and the additional codes for
 * invalid build options, template errors, file generation failures, and
 * unsupported v1 capabilities.
 */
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

/**
 * The code decoded by {@link CatalogBuildIssueCode}. Use `issue.code` to
 * group build failures independently of their messages.
 */
export type CatalogBuildIssueCode = typeof CatalogBuildIssueCode.Type;

/**
 * Checks one build diagnostic. Each issue requires a subject, a code, a
 * message, and an array of source locations. File and runtime details and
 * the underlying cause are optional.
 */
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

/**
 * One diagnostic in `CatalogBuildError.issues`, decoded by {@link CatalogBuildIssue}.
 *
 * **Details**
 *
 * `sources` can name several declaration sites for a duplicate or be empty
 * for an invalid build option. For a failed copy, `template` names the input
 * and `destination` names the project path. A failed runtime renderer reports
 * the affected `runtime` and the original `cause`.
 */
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
 * A failure while loading an entry, validating a catalog, or rendering files.
 * `message` summarizes the failure and `issues` contains the individual diagnostics.
 *
 * **Details**
 *
 * A build can report several failed files together. If a renderer fails for
 * more than one runtime, each failed runtime gets its own issue.
 *
 * **Example**
 *
 * ```ts
 * import type { CatalogBuildError } from "@stack-effect/author/Build"
 *
 * const missingTemplates = (error: CatalogBuildError) =>
 *   error.issues.flatMap(({ code, template, sources }) =>
 *     code === "missing-template" && template !== undefined
 *       ? [{ template, sources }]
 *       : [],
 *   )
 * ```
 */
export class CatalogBuildError extends Schema.TaggedError<
  CatalogBuildError,
  { readonly brand: unique symbol }
>()("CatalogBuildError", { issues: Schema.Array(CatalogBuildIssue) }) {
  /** A summary with one line per issue and the available source locations. */
  override get message(): string {
    return ["Catalog build failed:", ...this.issues.map(formatIssue)].join(
      "\n  ",
    );
  }
}

/**
 * Checks a template record for an integer contribution index and string
 * values for the field name, contribution path, and template path.
 */
export const TemplateProvenance = Schema.Struct({
  contribution: Schema.Int,
  field: Schema.String,
  contributionPath: Schema.String,
  template: Schema.String,
});

/**
 * The link between a published field and its source file, decoded by
 * {@link TemplateProvenance}.
 *
 * **Details**
 *
 * `contribution` is the zero-based index in the definition's `contributions`
 * array. `field` names the property that uses the template, such as `contents`.
 * `template` is relative to the catalog root. `contributionPath` is the project
 * path before the scaffolder expands tokens such as `{{stack:targetPath}}`.
 */
export type TemplateProvenance = typeof TemplateProvenance.Type;

/**
 * Checks a record with a {@link CatalogIssueSubject}, a source path, and an
 * array of {@link TemplateProvenance} records. The array can be empty.
 */
export const DefinitionProvenance = Schema.Struct({
  subject: CatalogIssueSubject,
  source: Schema.String,
  templates: Schema.Array(TemplateProvenance),
});

/**
 * The source of one local target or module, decoded by {@link DefinitionProvenance}.
 * `source` is relative to the catalog root. `templates` tracks fields that
 * reference templates. Reads inside a file generator leave no template record.
 */
export type DefinitionProvenance = typeof DefinitionProvenance.Type;

/**
 * Options for {@link buildCatalog} when building existing definition groups.
 * New entries use {@link BuildOptions} with `define`.
 */
export type BuildCatalogOptions = {
  /** The nonempty ID to publish in the v1 document. */
  readonly catalogId: string;
  /**
   * An existing directory given as a file URL or absolute path. Definition
   * sources and templates must stay inside it after symlinks resolve.
   */
  readonly root: URL | string;
  /**
   * Defaults to `"reject"`. `"allow"` includes local Finalize scripts in the
   * document. The CLI decides whether to run them at scaffold time.
   */
  readonly finalizeScripts?: "reject" | "allow";
  /**
   * `["official"]` links Official for validation and requires its document
   * in `official`. Omit both options for a standalone catalog.
   */
  readonly requires?: ReadonlyArray<"official">;
  /**
   * A document with ID `stack-effect-official`. The build rejects this
   * option unless `requires` includes `"official"`.
   */
  readonly official?: CatalogDocument;
};

/**
 * The result of a successful catalog build. Publish `json` and use
 * `provenance` to trace the document's definitions back to local files.
 */
export type BuildCatalogResult = {
  /** The encoded v1 document with a trailing newline. */
  readonly json: string;
  /** The decoded catalog with its source requirements and local definitions. */
  readonly document: CatalogDocument;
  /** One record per local target or module. These records stay out of the JSON. */
  readonly provenance: ReadonlyArray<DefinitionProvenance>;
};

/**
 * Builds a v1 catalog from existing target and module groups. For new catalogs,
 * use `define` and run the entry with {@link buildEntry}. Use `include` to
 * register existing groups in a `define` entry.
 *
 * **Details**
 *
 * The build checks options and sources, reads templates, decodes definitions,
 * checks references, and validates v1 capabilities. It stops at the first
 * stage that reports issues. For example, missing templates can hide broken
 * references until the next build.
 *
 * A build that requires Official uses the supplied document for validation.
 * It makes no network request and excludes Official definitions from the result.
 *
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

/**
 * The absolute directory containing the selected entry file. The CLI and
 * {@link buildEntry} supply it on each run, even when two entry files
 * re-export the same catalog.
 *
 * When running a statically imported entry that uses `BuildRoot.layer`, supply
 * its directory with `Effect.provideService(EntryDirectory, directory)`.
 */
export class EntryDirectory extends Context.Service<EntryDirectory, string>()(
  "@stack-effect/author/EntryDirectory",
) {}

/**
 * The absolute catalog directory for declaration sources, templates, and
 * file generators. `BuildRoot.layer(relative)` resolves it from {@link EntryDirectory}
 * using `Path.Path`.
 *
 * **Details**
 *
 * Use `BuildRoot.layer(".")` for files beside the entry. For an entry in
 * `src/registry.ts`, `BuildRoot.layer("..")` selects the parent of `src`.
 * Provide this layer last so other layers can read the root during startup.
 *
 * **Example**
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 * import { Effect } from "effect"
 *
 * // src/registry.ts reads templates/README.md from the catalog root.
 * const workspace = Catalog.target({
 *   kind: "workspace",
 *   title: "Workspace",
 *   description: "The project root",
 *   contributions: [Catalog.copy("templates/README.md", "README.md")],
 * })
 *
 * export default Catalog.define("acme", {}, workspace).pipe(
 *   Effect.provide(Catalog.BuildRoot.layer("..")),
 * )
 * ```
 */
export class BuildRoot extends Context.Service<BuildRoot, string>()(
  "@stack-effect/author/BuildRoot",
) {
  /**
   * Resolves `relative` against {@link EntryDirectory} and provides the result
   * as {@link BuildRoot}. Provide this layer last if other layers read the root.
   */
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

/**
 * Options for `define` that control definition order, links to Official, and
 * publication of Finalize scripts.
 *
 * **Details**
 *
 * An explicit Official reference in a registered declaration links Official.
 * A bare ID alone leaves the loader unused. To link a catalog that uses only
 * bare IDs, set `requires` to `["official"]`.
 *
 * The build checks for duplicate local IDs before it runs the loader. A linked
 * build emits `requires: ["official"]` and includes only local definitions.
 */
export type BuildOptions<OE = never, OR = never> = {
  /**
   * Defaults to `"sorted"` by target kind and module ID. `"declaration"` keeps
   * the first registration order within each list. Both preserve contribution order.
   */
  readonly order?: "sorted" | "declaration";
  /** `["official"]` links Official even if no declaration references it. */
  readonly requires?: ReadonlyArray<"official">;
  /**
   * Required for linked builds. The document must have ID `stack-effect-official`.
   * A loader runs once per linked build and adds its errors `OE` and service
   * requirements `OR` to the program.
   */
  readonly official?: CatalogDocument | Effect.Effect<CatalogDocument, OE, OR>;
  /**
   * Defaults to `"reject"`. `"allow"` publishes local Finalize scripts.
   * The CLI decides whether to run them at scaffold time.
   */
  readonly finalizeScripts?: "allow" | "reject";
};

/**
 * The build Effect returned by `define`. `E` includes errors from registration
 * and the Official loader. `R` includes extra services that declarations,
 * loaders, and deferred file generators need.
 *
 * Provide services for deferred edits around the whole program so they remain
 * available after registration.
 */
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
          subject: CatalogIssueSubject.cases.document.make({}),
          code: "invalid-options",
          sources: [String(entry)],
          message: Cause.pretty(cause),
          cause: error,
        },
      ],
    }),
  );
};

/**
 * Loads a local entry file, runs its default-exported Effect, and returns
 * the validated build result. The caller decides where to write the JSON.
 *
 * **Details**
 *
 * Pass a file URL or a path string. Relative paths start at the working
 * directory. The caller supplies `FileSystem` and `Path`. The loader sets
 * {@link EntryDirectory}, and the entry provides {@link BuildRoot} and any
 * additional services.
 *
 * **Gotchas**
 *
 * The loader preserves {@link CatalogBuildError} and wraps other entry failures
 * in an `invalid-options` issue. The issue names the entry in `sources` and
 * records the error in `cause`. Run a statically imported entry directly to
 * keep its typed errors.
 *
 * **Example**
 *
 * ```ts
 * import { NodeServices } from "@effect/platform-node"
 * import { buildEntry } from "@stack-effect/author/Build"
 * import { Effect, FileSystem } from "effect"
 *
 * const publish = Effect.gen(function* () {
 *   const { json } = yield* buildEntry("./src/registry.ts")
 *   const fs = yield* FileSystem.FileSystem
 *   yield* fs.writeFileString("./catalog.json", json)
 * })
 *
 * await Effect.runPromise(publish.pipe(Effect.provide(NodeServices.layer)))
 * ```
 */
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
