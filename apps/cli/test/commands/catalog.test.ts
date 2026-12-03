import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import {
  catalogSourcesFixture,
  errorMessage,
  withNodeServices,
} from "../fixtures/catalogSources";

describe("catalog workspace reset", () => {
  it.effect(
    "should leave targets and modules Deno does not support out of the default workspace",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const { run, directory, fs, path } = yield* catalogSourcesFixture;
          const root = path.join(directory, "catalog-deno");

          const { executed } = yield* run([
            "catalog",
            "workspace",
            "reset",
            "--runtime",
            "deno",
            "--root",
            root,
          ]);

          const manifest = yield* fs.readFileString(
            path.join(root, ".catalog-build-manifest.json"),
          );

          assert.include(manifest, '"moduleId"');
          assert.notInclude(manifest, "package-library");
          assert.notInclude(manifest, "cloudflare-worker");
          assert.notInclude(manifest, '"path": "apps/docs/');
          assert.include(
            executed.map(({ command }) => command),
            "git init --initial-branch=main",
          );
        }),
      ),
    60_000,
  );

  it.effect(
    "should reject an explicit module that Deno does not support",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const { runFailing, directory, path } = yield* catalogSourcesFixture;

          const { error, executed } = yield* runFailing([
            "catalog",
            "workspace",
            "reset",
            "--runtime",
            "deno",
            "--target",
            "package/library:package-library",
            "--root",
            path.join(directory, "catalog-deno"),
          ]);

          assert.propertyVal(error, "_tag", "BlueprintError");
          assert.include(
            errorMessage(error),
            "Runtime deno does not support module package-library",
          );
          assert.deepStrictEqual(executed, []);
        }),
      ),
    60_000,
  );

  it.effect(
    "should refuse to reset a folder that is not a generated workspace",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const { runFailing, directory, fs, path } =
            yield* catalogSourcesFixture;

          const root = path.join(directory, "project");
          const keep = path.join(root, "keep.txt");
          yield* fs.makeDirectory(root, { recursive: true });
          yield* fs.writeFileString(keep, "mine");

          const { error, executed } = yield* runFailing([
            "catalog",
            "workspace",
            "reset",
            "--root",
            root,
          ]);

          assert.propertyVal(error, "_tag", "WorkspaceResetRefused");
          assert.strictEqual(yield* fs.readFileString(keep), "mine");
          assert.deepStrictEqual(yield* fs.readDirectory(root), ["keep.txt"]);
          assert.deepStrictEqual(executed, []);
        }),
      ),
    60_000,
  );

  it.effect(
    "should refuse a root whose marker is not a regular file",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const { runFailing, directory, fs, path } =
            yield* catalogSourcesFixture;

          const root = path.join(directory, "project");
          yield* fs.makeDirectory(
            path.join(root, ".catalog-build-manifest.json"),
            { recursive: true },
          );
          yield* fs.writeFileString(path.join(root, "keep.txt"), "mine");

          const { error } = yield* runFailing([
            "catalog",
            "workspace",
            "reset",
            "--root",
            root,
          ]);

          assert.propertyVal(error, "_tag", "WorkspaceResetRefused");
          assert.strictEqual(
            yield* fs.readFileString(path.join(root, "keep.txt")),
            "mine",
          );
        }),
      ),
    60_000,
  );

  it.effect(
    "should refuse a symlinked root and leave its target intact",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const { runFailing, directory, fs, path } =
            yield* catalogSourcesFixture;

          const target = path.join(directory, "elsewhere");
          const root = path.join(directory, "link");
          yield* fs.makeDirectory(target);
          yield* fs.writeFileString(
            path.join(target, ".catalog-build-manifest.json"),
            "",
          );
          yield* fs.writeFileString(path.join(target, "keep.txt"), "mine");
          yield* fs.symlink(target, root);

          const { error } = yield* runFailing([
            "catalog",
            "workspace",
            "reset",
            "--root",
            root,
          ]);

          assert.propertyVal(error, "_tag", "WorkspaceResetRefused");
          assert.strictEqual(
            yield* fs.readFileString(path.join(target, "keep.txt")),
            "mine",
          );
        }),
      ),
    60_000,
  );
});
