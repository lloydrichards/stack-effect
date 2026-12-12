import { ApplyError, type StalePlanChange } from "@repo/domain/Apply";
import { RepositoryPath } from "@repo/domain/Plan";
import {
  Context,
  Data,
  Effect,
  FileSystem,
  Layer,
  Match,
  Option,
  Path,
  type PlatformError,
  Result,
} from "effect";
import { readRepositoryText } from "./repositoryState";

/** @internal */
export type WriteRequest = Data.TaggedEnum<{
  create: { path: RepositoryPath; contents: string };
  replace: {
    path: RepositoryPath;
    contents: string;
    reason: "modify" | "override";
  };
}>;

/** @internal */
export const WriteRequest = Data.taggedEnum<WriteRequest>();

/** @internal */
export type WriteAttempt = Data.TaggedEnum<{
  created: { path: RepositoryPath };
  modified: { path: RepositoryPath };
  unchanged: { path: RepositoryPath };
  failed: {
    path: RepositoryPath;
    reason: string;
    causes: Array<string>;
  };
}>;

/** @internal */
export const WriteAttempt = Data.taggedEnum<WriteAttempt>();

type InspectedPath = Data.TaggedEnum<{
  missing: {};
  directory: {};
  file: { contents: string };
}>;

const InspectedPath = Data.taggedEnum<InspectedPath>();

/**
 * A staging directory that could not be removed after a write.
 *
 * @internal
 */
export type StagingCleanup =
  | { path: RepositoryPath; cause: PlatformError.PlatformError }
  | undefined;

/**
 * Reads and atomically writes files under one repository root.
 *
 * @internal
 */
export type RepositoryFiles = {
  readonly read: (
    path: RepositoryPath,
    preserveByteOrderMark?: boolean,
  ) => Effect.Effect<Option.Option<string>, ApplyError>;
  readonly publish: (
    request: WriteRequest,
    guards: {
      readonly parentsReady: Effect.Effect<void>;
      readonly recheck: Effect.Effect<ReadonlyArray<StalePlanChange>>;
    },
  ) => Effect.Effect<{
    readonly outcome: Result.Result<ReadonlyArray<StalePlanChange>, ApplyError>;
    readonly cleanup: StagingCleanup;
  }>;
  // `onParentDirectoryReady` runs once the parent directory exists, before the file is written.
  readonly write: (
    request: WriteRequest,
    onParentDirectoryReady: Effect.Effect<void>,
  ) => Effect.Effect<{
    readonly outcome: Result.Result<WriteAttempt, ApplyError>;
    readonly cleanup: StagingCleanup;
  }>;
};

const expectedAttempt = (
  request: WriteRequest,
  existing: InspectedPath,
): Effect.Effect<WriteAttempt, ApplyError> =>
  Match.valueTags(request, {
    create: ({ path }) =>
      InspectedPath.$is("missing")(existing)
        ? Effect.succeed(WriteAttempt.created({ path }))
        : Effect.fail(
            new ApplyError({
              message: `Expected ${path} to be missing for create apply mode.`,
            }),
          ),
    replace: ({ path, contents, reason }) => {
      if (!InspectedPath.$is("file")(existing)) {
        return Effect.fail(
          new ApplyError({
            message: `Expected ${path} to be an existing file for ${reason} apply mode.`,
          }),
        );
      }

      return Effect.succeed(
        existing.contents === contents
          ? WriteAttempt.unchanged({ path })
          : WriteAttempt.modified({ path }),
      );
    },
  });

/** @internal */
export class AtomicWriter extends Context.Service<
  AtomicWriter,
  {
    readonly at: (repositoryRoot: string) => RepositoryFiles;
  }
>()("@repo/scaffold/AtomicWriter") {
  static readonly layer = Layer.effect(
    AtomicWriter,
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;

      const inspect = Effect.fnUntraced(function* (
        absolutePath: string,
        preserveByteOrderMark?: boolean,
      ) {
        const pathStat = yield* fileSystem.stat(absolutePath).pipe(
          Effect.asSome,
          Effect.catchReason(
            "PlatformError",
            "NotFound",
            () => Effect.succeedNone,
          ),
          Effect.mapError(
            (error) =>
              new ApplyError({
                message: `Could not inspect ${absolutePath}`,
                cause: error,
              }),
          ),
        );

        if (Option.isNone(pathStat)) {
          return InspectedPath.missing();
        }

        if (pathStat.value.type === "Directory") {
          return InspectedPath.directory();
        }

        const contents = yield* readRepositoryText(
          fileSystem,
          absolutePath,
          preserveByteOrderMark,
        ).pipe(
          Effect.mapError(
            (error) =>
              new ApplyError({
                message: `Could not read ${absolutePath}`,
                cause: error,
              }),
          ),
        );

        return InspectedPath.file({ contents });
      });

      const read = Effect.fnUntraced(function* (
        repositoryRoot: string,
        filePath: RepositoryPath,
        preserveByteOrderMark?: boolean,
      ) {
        const absolutePath = path.join(repositoryRoot, filePath);
        const existing = yield* inspect(absolutePath, preserveByteOrderMark);

        return yield* Match.valueTags(existing, {
          missing: () => Effect.succeedNone,
          directory: () =>
            Effect.fail(
              new ApplyError({
                message: `Expected ${absolutePath} to be a file.`,
              }),
            ),
          file: ({ contents }) => Effect.succeedSome(contents),
        });
      });

      const publish = Effect.fn("AtomicWriter.publish")(function* (
        root: string,
        request: WriteRequest,
        guards: Parameters<RepositoryFiles["publish"]>[1],
      ) {
        const destination = path.join(root, request.path);
        const parent = path.dirname(destination);
        let cleanup: StagingCleanup;

        const useStage = Effect.fnUntraced(function* (stage: string) {
          const file = path.join(stage, "contents");
          yield* fileSystem.writeFileString(file, request.contents, {
            flag: "wx",
          });

          if (WriteRequest.$is("replace")(request)) {
            const current = yield* fileSystem.lstat(destination);
            yield* fileSystem.chmod(file, current.mode & 0o777);
          }

          const changes = yield* guards.recheck;

          if (changes.length > 0) return changes;
          yield* WriteRequest.$is("create")(request)
            ? fileSystem.link(file, destination)
            : fileSystem.rename(file, destination);

          return changes;
        });

        const cleanStage = (stage: string) =>
          fileSystem.remove(stage, { force: true, recursive: true }).pipe(
            Effect.catch((cause) =>
              Effect.sync(() => {
                cleanup = {
                  path: RepositoryPath.make(
                    path.relative(root, stage).split(path.sep).join("/"),
                  ),
                  cause,
                };
              }),
            ),
          );

        const outcome = yield* Effect.gen(function* () {
          yield* fileSystem.makeDirectory(parent, { recursive: true });
          yield* guards.parentsReady;

          return yield* Effect.acquireUseRelease(
            fileSystem.makeTempDirectory({
              directory: parent,
              prefix: ".stack-effect-",
            }),
            useStage,
            cleanStage,
          );
        }).pipe(
          Effect.mapError(
            (cause) =>
              new ApplyError({
                message: `Could not publish ${request.path}`,
                cause,
              }),
          ),
          Effect.result,
        );

        return { outcome, cleanup };
      });

      const write = Effect.fn("AtomicWriter.write")(function* (
        repositoryRoot: string,
        request: WriteRequest,
        onParentDirectoryReady: Effect.Effect<void>,
      ) {
        let cleanup: StagingCleanup;

        const outcome = yield* Effect.gen(function* () {
          const existing = yield* inspect(
            path.join(repositoryRoot, request.path),
          );

          const attempt = yield* expectedAttempt(request, existing);

          if (WriteAttempt.$is("unchanged")(attempt)) {
            return attempt;
          }

          // The caller already rechecked this path before the write.
          const published = yield* publish(repositoryRoot, request, {
            parentsReady: onParentDirectoryReady,
            recheck: Effect.succeed([]),
          });

          cleanup = published.cleanup;

          if (Result.isFailure(published.outcome)) {
            return yield* published.outcome.failure;
          }

          return attempt;
        }).pipe(Effect.result);

        return { outcome, cleanup };
      });

      return AtomicWriter.of({
        at: (repositoryRoot) => ({
          publish: (request, guards) =>
            publish(repositoryRoot, request, guards),
          read: (filePath, preserveByteOrderMark) =>
            read(repositoryRoot, filePath, preserveByteOrderMark),
          write: (request, onParentDirectoryReady) =>
            write(repositoryRoot, request, onParentDirectoryReady),
        }),
      });
    }),
  );
}
