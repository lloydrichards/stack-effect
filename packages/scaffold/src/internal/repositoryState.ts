import { StalePlanChange } from "@repo/domain/Apply";
import {
  type PackageOwner,
  type PlanBaseline,
  PlanBaselinePath,
  PlanError,
  type RepositoryPath,
  repositoryRootPath,
  byPath,
} from "@repo/domain/Plan";
import {
  Array as Arr,
  Context,
  Data,
  Effect,
  Equivalence,
  FileSystem,
  Layer,
  Option,
  Order,
  Path,
  Predicate,
} from "effect";
import * as Digest from "effect/crypto/Digest";
import type { CheckoutIdentity } from "../Plan";
import {
  CaseInsensitive,
  assertDistinctOwners,
  parsePackageOwner,
} from "./packageOwnership";

type CapturedPath = { path: RepositoryPath; configLink?: true };

/** @internal */
export type RepositoryEntry = Data.TaggedEnum<{
  missing: CapturedPath;
  directory: CapturedPath;
  file: CapturedPath & { contents: string };
}>;

const RepositoryEntry = Data.taggedEnum<RepositoryEntry>();

/**
 * Read the existing text for composition, retaining the encoding mark when requested.
 *
 * @internal
 */
export const readRepositoryText = (
  fs: FileSystem.FileSystem,
  path: string,
  preserveByteOrderMark = false,
) =>
  preserveByteOrderMark
    ? fs
        .readFile(path)
        .pipe(
          Effect.map((bytes) =>
            new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes),
          ),
        )
    : fs.readFileString(path);

/**
 * The fingerprinted baseline of a capture and the text contents it was taken from.
 *
 * @internal
 */
export type RepositoryCapture = {
  readonly baseline: PlanBaseline;
  readonly entries: ReadonlyArray<RepositoryEntry>;
};

const sameOwners = Arr.makeEquivalence(
  Equivalence.Struct({
    path: Equivalence.String,
    name: Equivalence.String,
  }),
);

/**
 * List how `actual` differs from `expected`, by path and change kind.
 *
 * @internal
 */
export const compare = (
  expected: PlanBaseline,
  actual: PlanBaseline,
): ReadonlyArray<StalePlanChange> => {
  const actualByPath = new Map(
    actual.paths.map((entry) => [entry.path, entry] as const),
  );

  return [
    ...(expected.root === actual.root
      ? []
      : [
          StalePlanChange.make({
            path: repositoryRootPath,
            kind: "rootChanged",
          }),
        ]),
    ...(expected.packageOwners === undefined ||
    (actual.packageOwners !== undefined &&
      sameOwners(expected.packageOwners, actual.packageOwners))
      ? []
      : [StalePlanChange.make({ path: repositoryRootPath, kind: "modified" })]),
    ...expected.paths.flatMap((entry): ReadonlyArray<StalePlanChange> => {
      const current = actualByPath.get(entry.path);

      if (current === undefined) return [{ path: entry.path, kind: "deleted" }];

      if (entry._tag === current._tag) {
        if (
          ("configLink" in entry ? entry.configLink : undefined) !==
          ("configLink" in current ? current.configLink : undefined)
        ) {
          return [{ path: entry.path, kind: "typeChanged" }];
        }

        return Predicate.isTagged(entry, "file") &&
          Predicate.isTagged(current, "file") &&
          entry.sha256 !== current.sha256
          ? [{ path: entry.path, kind: "modified" }]
          : [];
      }

      if (Predicate.isTagged(entry, "missing"))
        return [{ path: entry.path, kind: "created" }];

      if (Predicate.isTagged(current, "missing"))
        return [{ path: entry.path, kind: "deleted" }];

      return [{ path: entry.path, kind: "typeChanged" }];
    }),
  ];
};

/**
 * Repository state operations bound to one repository root.
 *
 * @internal
 */
export type Repository = {
  readonly identity: Effect.Effect<CheckoutIdentity | undefined, PlanError>;
  readonly presentDirectories: (
    paths: ReadonlyArray<RepositoryPath>,
  ) => Effect.Effect<ReadonlyArray<RepositoryPath>>;
  readonly capture: (
    paths: ReadonlyArray<RepositoryPath>,
  ) => Effect.Effect<RepositoryCapture, PlanError>;
  // Checks every path in `baseline`; narrow `baseline.paths` to check fewer.
  readonly verify: (
    baseline: PlanBaseline,
  ) => Effect.Effect<ReadonlyArray<StalePlanChange>>;
  // Discovers roots through grouping directories; package contents are not owners.
  readonly discoverOwners: Effect.Effect<
    ReadonlyArray<PackageOwner>,
    PlanError
  >;
};

/** @internal */
export class RepositoryState extends Context.Service<
  RepositoryState,
  {
    readonly at: (repositoryRoot: string) => Repository;
  }
>()("@repo/scaffold/RepositoryState") {
  static readonly layer = Layer.effect(
    RepositoryState,
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const crypto = yield* Digest.Digest;

      const statOption = (absolutePath: string) =>
        fileSystem.stat(absolutePath).pipe(
          Effect.asSome,
          Effect.catchReason(
            "PlatformError",
            "NotFound",
            () => Effect.succeedNone,
          ),
        );

      const lstatOption = (absolutePath: string) =>
        fileSystem.lstat(absolutePath).pipe(
          Effect.asSome,
          Effect.catchReason(
            "PlatformError",
            "NotFound",
            () => Effect.succeedNone,
          ),
        );

      // Resolve through the nearest existing ancestor so a root that does not exist yet keeps its identity.
      const canonicalRoot = Effect.fnUntraced(function* (
        repositoryRoot: string,
      ) {
        const absoluteRoot = path.resolve(repositoryRoot);
        let current = absoluteRoot;
        const suffix: Array<string> = [];

        while (true) {
          const resolved = yield* fileSystem.realPath(current).pipe(
            Effect.asSome,
            Effect.catchReason(
              "PlatformError",
              "NotFound",
              () => Effect.succeedNone,
            ),
            Effect.mapError(
              (cause) =>
                new PlanError({
                  message: "Could not resolve the repository root.",
                  cause,
                }),
            ),
          );

          if (Option.isSome(resolved)) {
            return path.join(resolved.value, ...suffix.toReversed());
          }

          const parent = path.dirname(current);

          if (parent === current) {
            return absoluteRoot;
          }

          suffix.push(path.basename(current));
          current = parent;
        }
      });

      const readEntry = Effect.fnUntraced(function* (
        repositoryRoot: string,
        snapshotPath: RepositoryPath,
      ): Effect.fn.Return<RepositoryEntry, PlanError> {
        const absolutePath = path.join(repositoryRoot, snapshotPath);

        const symbolicLink = new PlanError({
          message: `Symbolic link in repository path ${snapshotPath} is unsupported.`,
        });

        const entry = yield* lstatOption(absolutePath).pipe(
          Effect.mapError(
            (cause) =>
              new PlanError({
                message: `Could not inspect ${snapshotPath}`,
                cause,
              }),
          ),
        );

        if (Option.isNone(entry)) {
          return RepositoryEntry.missing({ path: snapshotPath });
        }

        let info = entry.value;

        if (info.type === "SymbolicLink") {
          // The CLI loads project config through a link. Capture its contents as an input.
          if (snapshotPath !== "." && snapshotPath !== "stack.effect.json") {
            return yield* symbolicLink;
          }

          const target = yield* statOption(absolutePath).pipe(
            Effect.mapError(
              (cause) =>
                new PlanError({
                  message: `Could not inspect ${snapshotPath}`,
                  cause,
                }),
            ),
          );

          if (Option.isNone(target) && snapshotPath === "stack.effect.json") {
            return RepositoryEntry.missing({
              path: snapshotPath,
              configLink: true,
            });
          }

          if (
            Option.isNone(target) ||
            (snapshotPath !== "." && target.value.type !== "File")
          ) {
            return yield* symbolicLink;
          }

          info = target.value;
        }

        if (info.type === "Directory") {
          return RepositoryEntry.directory({ path: snapshotPath });
        }

        if (info.type !== "File") {
          return yield* new PlanError({
            message: `Unsupported repository entry at ${snapshotPath}: ${info.type}.`,
          });
        }

        const bytes = yield* fileSystem.readFile(absolutePath).pipe(
          Effect.mapError(
            (cause) =>
              new PlanError({
                message: `Could not read ${snapshotPath}`,
                cause,
              }),
          ),
        );

        if (bytes.includes(0)) {
          return yield* new PlanError({
            message: `Non-text repository file at ${snapshotPath} is unsupported.`,
          });
        }

        const contents = yield* Effect.try({
          try: () =>
            new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
              bytes,
            ),
          catch: (cause) =>
            new PlanError({
              message: `Non-text repository file at ${snapshotPath} is unsupported.`,
              cause,
            }),
        });

        const file = { path: snapshotPath, contents };

        return RepositoryEntry.file(
          entry.value.type === "SymbolicLink"
            ? { ...file, configLink: true }
            : file,
        );
      });

      const readEntries = Effect.fnUntraced(function* (
        repositoryRoot: string,
        paths: ReadonlyArray<RepositoryPath>,
      ) {
        const snapshotPaths = [...new Set(paths)].sort(Order.String);

        return yield* Effect.forEach(snapshotPaths, (snapshotPath) =>
          readEntry(repositoryRoot, snapshotPath),
        );
      });

      const fingerprintEntry = (
        entry: RepositoryEntry,
      ): Effect.Effect<PlanBaselinePath> =>
        Predicate.isTagged(entry, "file")
          ? crypto
              .digestHex(
                Digest.sha256,
                new TextEncoder().encode(entry.contents),
              )
              .pipe(
                Effect.map((sha256) => {
                  const file = { path: entry.path, sha256 };

                  return PlanBaselinePath.cases.file.make(
                    entry.configLink ? { ...file, configLink: true } : file,
                  );
                }),
              )
          : Effect.succeed(entry);

      const fingerprint = (entries: ReadonlyArray<RepositoryEntry>) =>
        Effect.forEach(entries, fingerprintEntry);

      const inspectOwnerEntry = Effect.fnUntraced(function* (
        repositoryRoot: string,
        relative: string,
      ) {
        const entry = yield* lstatOption(
          path.join(repositoryRoot, relative),
        ).pipe(
          Effect.mapError(
            (cause) =>
              new PlanError({
                message: `Cannot inspect package ownership at ${relative}: could not stat entry`,
                cause,
              }),
          ),
        );

        if (Option.isSome(entry) && entry.value.type === "SymbolicLink") {
          return yield* new PlanError({
            message: `Cannot inspect package ownership at ${relative}: symbolic links are unsupported`,
          });
        }

        return entry;
      });

      const readOwnerManifest = Effect.fnUntraced(function* (
        repositoryRoot: string,
        manifestPath: string,
      ) {
        const manifest = yield* inspectOwnerEntry(repositoryRoot, manifestPath);

        if (Option.isNone(manifest) || manifest.value.type !== "File")
          return yield* new PlanError({
            message: `Cannot inspect package ownership at ${manifestPath}: expected regular file`,
          });

        const contents = yield* fileSystem
          .readFileString(path.join(repositoryRoot, manifestPath))
          .pipe(
            Effect.mapError(
              (cause) =>
                new PlanError({
                  message: `Cannot inspect package ownership at ${manifestPath}: could not read manifest`,
                  cause,
                }),
            ),
          );

        return yield* parsePackageOwner(manifestPath, contents);
      });

      const visitOwners = Effect.fnUntraced(function* (
        repositoryRoot: string,
        relative: string,
      ): Effect.fn.Return<ReadonlyArray<PackageOwner>, PlanError> {
        const entry = yield* inspectOwnerEntry(repositoryRoot, relative);

        if (Option.isNone(entry)) return [];

        if (entry.value.type !== "Directory")
          return yield* new PlanError({
            message: `Cannot inspect package ownership at ${relative}: expected directory`,
          });

        const names = yield* fileSystem
          .readDirectory(path.join(repositoryRoot, relative))
          .pipe(
            Effect.mapError(
              (cause) =>
                new PlanError({
                  message: `Cannot inspect package ownership at ${relative}: could not list directory`,
                  cause,
                }),
            ),
          );

        const alias = names.find(
          (name) =>
            CaseInsensitive(name, "package.json") && name !== "package.json",
        );

        if (alias !== undefined)
          return yield* new PlanError({
            message: `Cannot inspect package ownership at ${relative}/${alias}: package manifests must use the canonical package.json filename`,
          });

        if (names.includes("package.json")) {
          return [
            yield* readOwnerManifest(
              repositoryRoot,
              `${relative}/package.json`,
            ),
          ];
        }

        const candidates = names
          .filter(
            (name) =>
              !name.startsWith(".") && !CaseInsensitive(name, "node_modules"),
          )
          .sort(Order.String);

        const owners = yield* Effect.forEach(candidates, (name) =>
          visitChildOwners(repositoryRoot, `${relative}/${name}`),
        );

        return owners.flat();
      });

      const visitChildOwners = Effect.fnUntraced(function* (
        repositoryRoot: string,
        child: string,
      ) {
        const entry = yield* inspectOwnerEntry(repositoryRoot, child);

        if (Option.isSome(entry) && entry.value.type === "Directory") {
          return yield* visitOwners(repositoryRoot, child);
        }

        return [];
      });

      const discoverOwners = Effect.fn("RepositoryState.discoverOwners")(
        function* (repositoryRoot: string) {
          const owners = (yield* Effect.forEach(["apps", "packages"], (group) =>
            visitOwners(repositoryRoot, group),
          ))
            .flat()
            .sort(byPath);

          yield* assertDistinctOwners(owners);

          return owners;
        },
      );

      const capture = Effect.fn("RepositoryState.capture")(function* (
        repositoryRoot: string,
        paths: ReadonlyArray<RepositoryPath>,
      ) {
        const entries = yield* readEntries(repositoryRoot, paths);

        const baseline = {
          root: yield* canonicalRoot(repositoryRoot),
          paths: yield* fingerprint(entries),
          packageOwners: yield* discoverOwners(repositoryRoot),
        };

        return { baseline, entries };
      });

      const verifyEntry = Effect.fnUntraced(function* (
        repositoryRoot: string,
        root: string,
        entry: PlanBaselinePath,
      ) {
        const entries = yield* readEntries(repositoryRoot, [entry.path]);
        const actual = yield* fingerprint(entries);

        return compare({ root, paths: [entry] }, { root, paths: actual });
      });

      const verify = Effect.fn("RepositoryState.verify")(function* (
        repositoryRoot: string,
        baseline: PlanBaseline,
      ): Effect.fn.Return<ReadonlyArray<StalePlanChange>> {
        const currentRoot = yield* canonicalRoot(repositoryRoot).pipe(
          Effect.orElseSucceed(() => ""),
        );

        const expectedOwners = baseline.packageOwners;

        const ownershipChanged =
          expectedOwners !== undefined &&
          (yield* discoverOwners(repositoryRoot).pipe(
            Effect.map((owners) => !sameOwners(expectedOwners, owners)),
            Effect.orElseSucceed(() => true),
          ));

        const changes = yield* Effect.forEach(baseline.paths, (entry) =>
          verifyEntry(repositoryRoot, baseline.root, entry).pipe(
            Effect.orElseSucceed(() => [
              StalePlanChange.make({ path: entry.path, kind: "typeChanged" }),
            ]),
          ),
        );

        return [
          ...(ownershipChanged
            ? [
                StalePlanChange.make({
                  path: repositoryRootPath,
                  kind: "modified",
                }),
              ]
            : []),
          ...(currentRoot === baseline.root
            ? []
            : [
                StalePlanChange.make({
                  path: repositoryRootPath,
                  kind: "rootChanged",
                }),
              ]),
          ...changes.flat(),
        ];
      });

      return RepositoryState.of({
        at: (repositoryRoot) => ({
          identity: statOption(repositoryRoot).pipe(
            Effect.mapBoth({
              onSuccess: (entry) => {
                const stat = Option.getOrUndefined(entry);

                if (stat?.type !== "Directory" || Option.isNone(stat.ino))
                  return undefined;

                return { device: stat.dev, inode: stat.ino.value };
              },
              onFailure: (cause) =>
                new PlanError({
                  message: "Could not identify the checkout directory",
                  cause,
                }),
            }),
          ),
          presentDirectories: (paths) =>
            Effect.filter(paths, (entry) =>
              lstatOption(path.join(repositoryRoot, entry)).pipe(
                Effect.map(
                  (entry) => Option.getOrUndefined(entry)?.type === "Directory",
                ),
                Effect.orElseSucceed(() => false),
              ),
            ),
          capture: (paths) => capture(repositoryRoot, paths),
          verify: (baseline) => verify(repositoryRoot, baseline),
          discoverOwners: discoverOwners(repositoryRoot),
        }),
      });
    }),
  );
}
