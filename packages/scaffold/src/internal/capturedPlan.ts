import { VirtualFileSystem } from "@effect-vfs/core";
import { MemoryFileSystem } from "@effect-vfs/memory";
import {
  Apply,
  ApplyError,
  ApplyResult,
  MaterializedApply,
  MaterializedFile,
} from "@repo/domain/Apply";
import {
  byPath,
  PlanError,
  type Plan,
  type PlanBaseline,
  type PlanOutcome,
  type RepositoryPath,
} from "@repo/domain/Plan";
import { Context, Effect, Option, Predicate, Schema } from "effect";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import { WriteRequest } from "./atomicWriter";
import { prepareOwnerWrites } from "./packageOwnership";
import type { RepositoryEntry } from "./repositoryState";
import { PreparedApplyAction, resolveWrites } from "./resolveWrites";
import {
  registerWorkspaceMembers,
  workspaceManifestPaths,
} from "./workspaceMembership";

const capturedRoot = "/workspace";
const capturedPath = (path: string) => `${capturedRoot}/${path}`;

/** @internal */
export const capturePlan = Effect.fnUntraced(function* (
  plan: Plan,
  captured: ReadonlyArray<RepositoryEntry>,
  assessedOutcomes: ReadonlyArray<PlanOutcome>,
  baseline: PlanBaseline,
) {
  const manifests = new Map(
    captured.flatMap((entry) =>
      Predicate.isTagged(entry, "file") &&
      workspaceManifestPaths.includes(entry.path)
        ? [[entry.path, entry.contents] as const]
        : [],
    ),
  );

  const crypto = Context.make(Digest.Digest, yield* Digest.Digest).pipe(
    Context.add(SecureRandom.SecureRandom, yield* SecureRandom.SecureRandom),
  );

  const base = yield* Effect.gen(function* () {
    const volume = yield* VirtualFileSystem.make();
    const fs = yield* MemoryFileSystem.bind(volume);
    yield* fs.makeDirectory(capturedRoot);

    for (const entry of captured) {
      if (Predicate.isTagged(entry, "missing") || entry.path === ".") continue;
      const path = capturedPath(entry.path);

      if (Predicate.isTagged(entry, "directory")) {
        yield* fs.makeDirectory(path, { recursive: true });
      } else {
        // Plan already dropped one byte order mark, and Resolve reads through a decoder that drops one.
        yield* fs.writeFileString(path, `\uFEFF${entry.contents}`);
      }
    }

    return yield* volume.snapshot;
  }).pipe(
    Effect.mapError(
      (cause) =>
        new PlanError({
          message: "Could not capture Plan files in memory",
          cause,
        }),
    ),
  );

  const resolve = Effect.fn("Resolve")(
    function* (decisions: Apply["decisions"]) {
      const input = yield* Apply.makeEffect({ plan, decisions });
      const overlay = yield* VirtualFileSystem.makeOverlay(base);
      const fs = yield* MemoryFileSystem.bind(overlay);

      const read = (path: RepositoryPath) =>
        fs.readFileString(capturedPath(path)).pipe(
          Effect.asSome,
          Effect.catchReason(
            "PlatformError",
            "NotFound",
            () => Effect.succeedNone,
          ),
        );

      const owners = baseline.packageOwners ?? [];

      const skippedManifests = new Set(
        decisions
          .filter(
            ({ path, value }) =>
              value === "skip" && path.endsWith("/package.json"),
          )
          .map(({ path }) => path),
      );

      const outcomes =
        skippedManifests.size === 0
          ? plan.outcomes
          : yield* Effect.gen(function* () {
              const updated = yield* registerWorkspaceMembers(
                assessedOutcomes.filter(
                  ({ path }) => !skippedManifests.has(path),
                ),
                manifests,
                owners.map(({ path }) => path),
              );

              return updated.sort(byPath);
            });

      const prepared = yield* resolveWrites(outcomes, input.decisions, {
        read,
      });

      const writes = prepared
        .filter(PreparedApplyAction.$is("write"))
        .map(({ request }) => request);

      const ownerWrites = yield* prepareOwnerWrites(owners, writes);

      const resolved = yield* Effect.forEach(writes, ({ path, contents }) =>
        Effect.gen(function* () {
          const previous = yield* read(path);

          if (Option.contains(previous, contents)) return Option.none();
          const absolutePath = capturedPath(path);
          yield* fs.makeDirectory(
            absolutePath.slice(0, absolutePath.lastIndexOf("/")),
            {
              recursive: true,
            },
          );
          yield* fs.writeFileString(absolutePath, contents);

          return Option.some(
            Option.isSome(previous)
              ? WriteRequest.replace({ path, contents, reason: "modify" })
              : WriteRequest.create({ path, contents }),
          );
        }),
      );

      const changes = resolved.flatMap(Option.toArray);

      const files = changes
        .map(({ path, contents, _tag }) =>
          MaterializedFile.make({
            path,
            contents,
            status: _tag === "create" ? "created" : "modified",
          }),
        )
        .sort(byPath);

      const changed = new Set(files.map(({ path }) => path));

      const materialized = MaterializedApply.make({
        apply: new ApplyResult({
          created: files
            .filter(({ status }) => status === "created")
            .map(({ path }) => path),
          modified: files
            .filter(({ status }) => status === "modified")
            .map(({ path }) => path),
          skipped: plan.outcomes
            .map(({ path }) => path)
            .filter((path) => !changed.has(path)),
          failed: [],
        }),
        files,
      });

      return {
        preview: materialized,
        writes: changes,
        owners: ownerWrites,
      };
    },
    (effect) =>
      effect.pipe(
        Effect.provideContext(crypto),
        Effect.mapError((cause) =>
          Schema.is(ApplyError)(cause)
            ? cause
            : new ApplyError({
                message: "Could not resolve the captured Plan",
                cause,
              }),
        ),
      ),
  );

  return resolve;
});
