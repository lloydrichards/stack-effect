import { Effect, FileSystem, Path, Predicate } from "effect";
import type { CatalogBuildIssue } from "../Build";

/** @internal */
export const decodeUtf8 = (bytes: Uint8Array) =>
  Effect.try({
    try: () =>
      new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes),
    catch: () => "is not valid UTF-8",
  });

/**
 * @internal
 * Resolves file URLs and absolute paths, confined to the catalog root. Paths
 * are compared after resolving symlinks, so a link cannot reach outside root.
 */
export const makeLocations = Effect.fn("Authoring.locations")(function* (
  root: URL | string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const toFilePath = (location: URL | string) =>
    Predicate.isString(location) && path.isAbsolute(location)
      ? Effect.succeed(path.resolve(location))
      : Effect.try({
          try: () => new URL(location),
          catch: () => "is not a file URL or absolute path",
        }).pipe(
          Effect.flatMap((url) =>
            path
              .fromFileUrl(url)
              .pipe(
                Effect.mapError(() => "is not a file URL or absolute path"),
              ),
          ),
        );

  /** The real path of a file, or of its parent when the file does not exist. */
  const realPathOf = (file: string) =>
    fs.realPath(file).pipe(
      Effect.catch(() =>
        fs.realPath(path.dirname(file)).pipe(
          Effect.map((directory) => path.join(directory, path.basename(file))),
          Effect.orElseSucceed(() => file),
        ),
      ),
    );

  const rootPath = yield* toFilePath(root).pipe(
    Effect.flatMap((file) =>
      fs.stat(file).pipe(
        Effect.filterOrFail((info) => info.type === "Directory"),
        Effect.andThen(() => fs.realPath(file)),
        Effect.mapError(() => "is not an existing directory"),
      ),
    ),
    Effect.mapError((reason): ReadonlyArray<CatalogBuildIssue> => [
      {
        subject: { _tag: "document" },
        code: "invalid-options",
        message: `root ${String(root)} ${reason}`,
        sources: [],
      },
    ]),
  );

  /** A location as a root-relative POSIX path, failing outside the root. */
  const withinRoot = (location: URL | string) =>
    toFilePath(location).pipe(
      Effect.flatMap(realPathOf),
      Effect.flatMap((file) => {
        const relative = path.relative(rootPath, file);

        return relative === "" ||
          relative === ".." ||
          relative.startsWith(`..${path.sep}`) ||
          path.isAbsolute(relative)
          ? Effect.fail("is outside the catalog root")
          : Effect.succeed({
              file,
              display: relative.split(path.sep).join("/"),
            });
      }),
    );

  const fromRoot = (source: string) =>
    withinRoot(path.resolve(rootPath, source));

  return { withinRoot, fromRoot };
});

/** @internal */
export type Locations = Effect.Success<ReturnType<typeof makeLocations>>;
