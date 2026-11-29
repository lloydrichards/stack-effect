import {
  Apply,
  ApplyError,
  ApplyResult,
  type StalePlanChange,
  StalePlan,
} from "@repo/domain/Apply";
import {
  type PackageOwner,
  type PlanBaseline,
  type PlanBaselinePath,
  type RepositoryPath,
  byPath,
} from "@repo/domain/Plan";
import { Array as Arr, Effect } from "effect";
import type { Applier } from "../Apply";
import {
  AtomicWriter,
  type RepositoryFiles,
  WriteAttempt,
  type WriteRequest,
} from "./atomicWriter";
import { prepareOwnerWrites } from "./packageOwnership";
import { type Repository, RepositoryState } from "./repositoryState";
import { PreparedApplyAction, resolveWrites } from "./resolveWrites";

// Writes in execution order: owner manifests first, so package boundaries exist before
// files inside them are published.
type WriteBatch = {
  baseline: PlanBaseline;
  writes: ReadonlyArray<WriteRequest>;
  skipped: ReadonlyArray<RepositoryPath>;
  owners: ReadonlyArray<PackageOwner>;
};

const emptyResult = new ApplyResult({
  created: [],
  modified: [],
  skipped: [],
  failed: [],
});

const manifestPathOf = (owner: PackageOwner) => `${owner.path}/package.json`;

const stalePlanMessage = (
  changes: ReadonlyArray<StalePlanChange>,
  partialResult: ApplyResult,
) => {
  const written = [...partialResult.created, ...partialResult.modified];
  return `Repository changed since planning: ${changes.map((change) => `${change.path} (${change.kind})`).join(", ")}. ${written.length > 0 ? `Already written: ${written.join(", ")}. ` : ""}Replan and try again.`;
};

const makeWriteBatch = (
  baseline: PlanBaseline,
  prepared: ReadonlyArray<PreparedApplyAction>,
  owners: ReadonlyArray<PackageOwner>,
): WriteBatch => {
  const writes = prepared
    .filter(PreparedApplyAction.$is("write"))
    .map(({ request }) => request);
  const ownerManifestPaths = new Set(owners.map(manifestPathOf));
  return {
    baseline,
    writes: [
      ...writes.filter((write) => ownerManifestPaths.has(write.path)),
      ...writes.filter((write) => !ownerManifestPaths.has(write.path)),
    ],
    skipped: prepared
      .filter(PreparedApplyAction.$is("skip"))
      .map(({ path }) => path),
    owners,
  };
};

const pathsOf = (attempts: ReadonlyArray<{ readonly path: RepositoryPath }>) =>
  attempts.map(({ path }) => path);

const toApplyResult = (
  batch: WriteBatch,
  attempts: ReadonlyArray<WriteAttempt>,
) =>
  new ApplyResult({
    created: pathsOf(attempts.filter(WriteAttempt.$is("created"))),
    modified: pathsOf(attempts.filter(WriteAttempt.$is("modified"))),
    skipped: Arr.dedupe([
      ...batch.skipped,
      ...pathsOf(attempts.filter(WriteAttempt.$is("unchanged"))),
    ]),
    failed: attempts
      .filter(WriteAttempt.$is("failed"))
      .map(({ path, reason, causes }) => ({ path, reason, causes })),
  }).toSorted();

const relevantBaseline = (
  baseline: PlanBaseline,
  filePath: RepositoryPath,
  createdDirectories: ReadonlySet<RepositoryPath>,
  expectedOwners: PlanBaseline["packageOwners"],
): PlanBaseline => ({
  root: baseline.root,
  packageOwners: expectedOwners,
  paths: baseline.paths
    .filter(
      (entry) =>
        entry.path === "." ||
        entry.path === filePath ||
        filePath.startsWith(`${entry.path}/`),
    )
    .map((entry): PlanBaselinePath =>
      createdDirectories.has(entry.path)
        ? { _tag: "directory", path: entry.path }
        : entry,
    ),
});

const missingAncestors = (baseline: PlanBaseline, filePath: RepositoryPath) =>
  baseline.paths
    .filter(
      (entry) =>
        entry._tag === "missing" &&
        (entry.path === "." || filePath.startsWith(`${entry.path}/`)),
    )
    .map((entry) => entry.path);

// Messages along an error's `cause` chain, outermost first, so a failed row
// keeps the filesystem reason that its own message leaves out.
const causeMessages = (error: Error): Array<string> =>
  error.cause instanceof Error
    ? [error.cause.message, ...causeMessages(error.cause)]
    : [];

/** @internal */
export const makeApplier = Effect.gen(function* () {
  const atomicWriter = yield* AtomicWriter;
  const repositoryState = yield* RepositoryState;

  const verifyBaseline = Effect.fnUntraced(function* (
    repository: Repository,
    baseline: PlanBaseline,
  ) {
    const changes = yield* repository.verify(baseline);
    if (changes.length > 0) {
      return yield* new StalePlan({
        changes,
        partialResult: emptyResult,
        message: stalePlanMessage(changes, emptyResult),
      });
    }
  });

  const validateOwnerWrites = Effect.fnUntraced(function* (
    repository: Repository,
    baseline: PlanBaseline,
    prepared: ReadonlyArray<PreparedApplyAction>,
  ) {
    const existing =
      baseline.packageOwners ??
      (yield* repository.discoverOwners.pipe(
        Effect.mapError(
          (error) =>
            new ApplyError({
              message: error.message,
              cause: error,
            }),
        ),
      ));
    return yield* prepareOwnerWrites(
      existing,
      prepared
        .filter(PreparedApplyAction.$is("write"))
        .map(({ request }) => request),
    ).pipe(
      Effect.mapError(
        (error) =>
          new ApplyError({
            message: error.message,
            cause: error,
          }),
      ),
    );
  });

  const executeWrites = Effect.fnUntraced(function* (
    batch: WriteBatch,
    repository: Repository,
    files: RepositoryFiles,
  ) {
    const attempts: Array<WriteAttempt> = [];
    const createdDirectories = new Set<RepositoryPath>();
    let expectedOwners = batch.baseline.packageOwners;

    // Each write rechecks only its own baseline entries, against the owners and
    // directories that earlier writes in this batch produced.
    for (const request of batch.writes) {
      const changes = yield* repository.verify(
        relevantBaseline(
          batch.baseline,
          request.path,
          createdDirectories,
          expectedOwners,
        ),
      );
      if (changes.length > 0) {
        const partialResult = toApplyResult(batch, attempts);
        return yield* new StalePlan({
          changes,
          partialResult,
          message: stalePlanMessage(changes, partialResult),
        });
      }

      const attempt = yield* files
        .write(
          request,
          Effect.sync(() =>
            missingAncestors(batch.baseline, request.path).forEach((path) =>
              createdDirectories.add(path),
            ),
          ),
        )
        .pipe(
          Effect.catch((error) =>
            Effect.succeed(
              WriteAttempt.failed({
                path: request.path,
                reason: error.message,
                causes: causeMessages(error),
              }),
            ),
          ),
        );
      attempts.push(attempt);

      const owner = batch.owners.find(
        (candidate) => manifestPathOf(candidate) === request.path,
      );
      if (
        expectedOwners !== undefined &&
        owner !== undefined &&
        (attempt._tag === "created" || attempt._tag === "modified")
      ) {
        expectedOwners = [
          ...expectedOwners.filter((existing) => existing.path !== owner.path),
          owner,
        ].sort(byPath);
      }
    }
    return attempts;
  });

  const apply = Effect.fn("Applier.apply")(function* ({
    apply: input,
    repositoryRoot,
  }: {
    apply: Apply;
    repositoryRoot: string;
  }) {
    // A structural `{ plan, decisions }` type-checks as Apply without the
    // decision checks, and a missing decision would then override a conflict.
    // Rebuilding runs them; a value that fails is a defect in the caller.
    const applyIntent = yield* Effect.sync(
      () => new Apply({ plan: input.plan, decisions: input.decisions }),
    );
    const repository = repositoryState.at(repositoryRoot);
    const files = atomicWriter.at(repositoryRoot);
    const { baseline } = applyIntent.plan;

    yield* verifyBaseline(repository, baseline);

    const prepared = yield* resolveWrites(
      applyIntent.plan.outcomes,
      applyIntent.decisions,
      files,
    );
    yield* verifyBaseline(repository, baseline);

    const owners = yield* validateOwnerWrites(repository, baseline, prepared);
    const batch = makeWriteBatch(baseline, prepared, owners);
    const attempts = yield* executeWrites(batch, repository, files);

    return toApplyResult(batch, attempts);
  });

  return { apply } satisfies Applier["Service"];
});
