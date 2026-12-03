import { Effect, Schema } from "effect";
import { duplicates } from "./Catalog";
import { byPath, Plan, RepositoryPath, RepositoryPathOrder } from "./Plan";

/**
 * A user's resolution for a conflicted path: override existing content or
 * skip the file entirely.
 *
 * @category Apply
 * @since 1.0.0
 */
const ApplyDecision = Schema.Struct({
  path: RepositoryPath,
  value: Schema.Literals(["override", "skip"]),
});

const conflictedPaths = (plan: Plan) =>
  new Set(
    plan.outcomes
      .filter((outcome) => outcome.classification === "conflict")
      .map((outcome) => outcome.path),
  );

/**
 * Combines a Plan with user decisions for all conflicted paths, forming the
 * complete execution intent.
 *
 * An Apply is valid only when every conflict in the Plan has exactly one
 * ApplyDecision. Construction and decoding reject a missing, extra, or
 * repeated decision.
 *
 * @category Apply
 * @since 1.0.0
 */
export class Apply extends Schema.Class<
  Apply,
  { readonly brand: unique symbol }
>("Apply")(
  Schema.Struct({
    plan: Plan,
    decisions: Schema.Array(ApplyDecision),
  }).check(
    Schema.makeFilter(({ decisions }) =>
      duplicates(decisions.map((decision) => decision.path)).map(
        (path) => `Duplicate apply decision for ${path}.`,
      ),
    ),
    Schema.makeFilter(({ plan, decisions }) => {
      const conflicted = conflictedPaths(plan);

      return decisions
        .filter((decision) => !conflicted.has(decision.path))
        .map(
          (decision) =>
            `Unexpected apply decision for non-conflicted path ${decision.path}.`,
        );
    }),
    Schema.makeFilter(({ plan, decisions }) => {
      const decided = new Set(decisions.map((decision) => decision.path));

      return [...conflictedPaths(plan)].flatMap((path) =>
        decided.has(path)
          ? []
          : [`Missing apply decision for conflicted path ${path}.`],
      );
    }),
  ),
) {}

export class ApplyError extends Schema.TaggedError<
  ApplyError,
  { readonly brand: unique symbol }
>()("ApplyError", {
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}

const ApplyFailedPath = Schema.Struct({
  path: RepositoryPath,
  reason: Schema.String,
  /** Messages along the failure's cause chain, outermost first. */
  causes: Schema.Array(Schema.String).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed([])),
  ),
});

/**
 * The outcome of executing an Apply against the filesystem.
 *
 * Categorizes every path by what happened: created, modified, skipped (by
 * user decision), or failed (due to execution errors). Provides a complete
 * audit trail for the FinalizeReport.
 *
 * @category Apply
 * @since 1.0.0
 */
export class ApplyResult extends Schema.Class<
  ApplyResult,
  { readonly brand: unique symbol }
>("ApplyResult")({
  created: Schema.Array(RepositoryPath),
  modified: Schema.Array(RepositoryPath),
  skipped: Schema.Array(RepositoryPath),
  failed: Schema.Array(ApplyFailedPath),
}) {
  toSorted(): ApplyResult {
    return new ApplyResult({
      created: [...this.created].sort(RepositoryPathOrder),
      modified: [...this.modified].sort(RepositoryPathOrder),
      skipped: [...this.skipped].sort(RepositoryPathOrder),
      failed: [...this.failed].sort(byPath),
    });
  }
}

export const StalePlanChange = Schema.Struct({
  path: RepositoryPath,
  kind: Schema.Literals([
    "created",
    "deleted",
    "modified",
    "typeChanged",
    "rootChanged",
  ]),
});

export type StalePlanChange = typeof StalePlanChange.Type;

/** A Plan no longer describes the repository being previewed or written. */
export class StalePlan extends Schema.TaggedError<
  StalePlan,
  { readonly brand: unique symbol }
>()("StalePlan", {
  message: Schema.String,
  changes: Schema.Array(StalePlanChange),
  partialResult: ApplyResult,
}) {}

/** Guarded publication stopped before completing the approved writes. */
export class PublicationError extends Schema.TaggedError<
  PublicationError,
  { readonly brand: unique symbol }
>()("PublicationError", {
  message: Schema.String,
  changes: Schema.Array(StalePlanChange),
  partialResult: ApplyResult,
  unattempted: Schema.Array(RepositoryPath),
  directories: Schema.Array(RepositoryPath),
  cleanup: Schema.optional(
    Schema.Struct({
      path: RepositoryPath,
      cause: Schema.Defect(),
    }),
  ),
}) {}

/** A created or modified file with its resolved contents. */
export const MaterializedFile = Schema.Struct({
  path: RepositoryPath,
  status: Schema.Literals(["created", "modified"]),
  contents: Schema.String,
});

/** The projected changes and file contents from an overlay Resolve. */
export const MaterializedApply = Schema.Struct({
  apply: ApplyResult,
  files: Schema.Array(MaterializedFile),
});

export type MaterializedApply = typeof MaterializedApply.Type;
