import { CatalogIssueSubject } from "@repo/domain/Catalog";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Order,
  Path,
  Predicate,
} from "effect";
import type { CatalogBuildIssue } from "../Build";

const isTemplatePath = (value: string) =>
  !value.includes("\\") &&
  !value.includes(":") &&
  !value.includes("{{") &&
  value
    .split("/")
    .every((part) => part !== "" && part !== "." && part !== "..");

const listFiles = Effect.fnUntraced(function* (
  fs: FileSystem.FileSystem,
  path: Path.Path,
  root: string,
  directory: string,
) {
  // Check each component before descending so a link cannot lead the walk outside the root.
  let base = root;

  for (const part of directory.split("/")) {
    base = path.join(base, part);

    if ((yield* fs.lstat(base)).type !== "Directory")
      return yield* Effect.fail(
        `Expected a directory without symlinks at ${directory}`,
      );
  }

  const pending = [""];
  const files: Array<string> = [];

  for (const prefix of pending) {
    const names = yield* fs.readDirectory(path.join(base, prefix));

    for (const name of Arr.sort(names, Order.String)) {
      const relative = prefix + name;

      if (!isTemplatePath(relative))
        return yield* Effect.fail(`Invalid template path ${relative}`);

      const info = yield* fs.lstat(path.join(base, relative));

      if (info.type === "Directory") pending.push(relative + "/");
      else if (info.type === "File") files.push(relative);
      else return yield* Effect.fail(`Cannot copy ${info.type} at ${relative}`);
    }
  }

  if (!files.length)
    return yield* Effect.fail("The template directory contains no files");

  return Arr.sort(files, Order.String);
});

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
        subject: CatalogIssueSubject.cases.document.make({}),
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

  const filesIn = (directory: string, relative: string | undefined) => {
    if (
      !isTemplatePath(directory) ||
      (relative !== undefined && !isTemplatePath(relative))
    )
      return Effect.fail("Expected a relative template path without traversal");

    if (relative !== undefined) return Effect.succeed([relative]);

    return listFiles(fs, path, rootPath, directory).pipe(
      Effect.mapError((reason) => {
        if (Predicate.isString(reason)) return reason;

        return Predicate.isTagged(reason.reason, "NotFound")
          ? "Template directory was not found"
          : "Template directory could not be read";
      }),
    );
  };

  return { withinRoot, fromRoot, filesIn };
});

/** @internal */
export type Locations = Effect.Success<ReturnType<typeof makeLocations>>;
