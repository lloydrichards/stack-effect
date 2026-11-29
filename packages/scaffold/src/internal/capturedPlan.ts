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
  type PlanOutcome,
  type RepositoryPath,
} from "@repo/domain/Plan";
import { Effect, Option, Schema } from "effect";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import type { CapturedPlan, CheckoutIdentity } from "../Plan";
import { prepareOwnerWrites } from "./packageOwnership";
import type { RepositoryEntry } from "./repositoryState";
import { PreparedApplyAction, resolveWrites } from "./resolveWrites";
import {
  registerWorkspaceMembers,
  workspaceManifestPaths,
} from "./workspaceMembership";

const publications = new WeakMap<
  MaterializedApply,
  {
    readonly baseline: Plan["baseline"];
    readonly identity: CheckoutIdentity;
    readonly materialized: MaterializedApply;
  }
>();

/** @internal */
export const publicationOf = (result: MaterializedApply) =>
  publications.get(result);

const capturedRoot = "/workspace";
const capturedPath = (path: string) => `${capturedRoot}/${path}`;

/** @internal */
export const capturePlan = Effect.fn("Planner.capture")(function* (
  plan: Plan,
  captured: ReadonlyArray<RepositoryEntry>,
  assessedOutcomes: ReadonlyArray<PlanOutcome>,
  checkoutIdentity?: CheckoutIdentity,
) {
  const manifests = new Map(
    captured.flatMap((entry) =>
      entry._tag === "file" && workspaceManifestPaths.includes(entry.path)
        ? [[entry.path, entry.contents] as const]
        : [],
    ),
  );
  const digest = yield* Digest.Digest;
  const random = yield* SecureRandom.SecureRandom;
  const base = yield* Effect.gen(function* () {
    const volume = yield* VirtualFileSystem.make();
    const fs = yield* MemoryFileSystem.bind(volume);
    yield* fs.makeDirectory(capturedRoot);
    for (const entry of captured) {
      if (entry._tag === "missing" || entry.path === ".") continue;
      const path = capturedPath(entry.path);
      if (entry._tag === "directory") {
        yield* fs.makeDirectory(path, { recursive: true });
      } else {
        yield* fs.writeFileString(path, entry.contents);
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

  const publicationBaseline = structuredClone(plan.baseline);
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
          Effect.mapError(
            (cause) =>
              new ApplyError({ message: `Could not read ${path}`, cause }),
          ),
        );
      const owners = plan.baseline.packageOwners ?? [];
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
      yield* prepareOwnerWrites(owners, writes).pipe(
        Effect.mapError(
          (cause) => new ApplyError({ message: cause.message, cause }),
        ),
      );

      const resolved = yield* Effect.forEach(writes, (write) =>
        Effect.gen(function* () {
          const previous = yield* read(write.path);
          if (Option.contains(previous, write.contents)) return Option.none();
          const path = capturedPath(write.path);
          yield* fs.makeDirectory(path.slice(0, path.lastIndexOf("/")), {
            recursive: true,
          });
          yield* fs.writeFileString(path, write.contents);
          return Option.some(
            MaterializedFile.make({
              path: write.path,
              status: Option.isSome(previous) ? "modified" : "created",
              contents: write.contents,
            }),
          );
        }),
      );
      const files = resolved.flatMap(Option.toArray).sort(byPath);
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
      if (checkoutIdentity !== undefined) {
        publications.set(materialized, {
          baseline: publicationBaseline,
          identity: checkoutIdentity,
          materialized: structuredClone(materialized),
        });
      }
      return materialized;
    },
    (effect) =>
      effect.pipe(
        Effect.provideService(Digest.Digest, digest),
        Effect.provideService(SecureRandom.SecureRandom, random),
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

  return { plan, resolve } satisfies CapturedPlan;
});
