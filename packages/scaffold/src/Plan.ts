/**
 * Planning: collects each Blueprint node's contributions and assesses them
 * against the repository to produce a Plan of per-path outcomes.
 */
import type { CatalogReader } from "@repo/catalog/Catalog";
import type { Apply, ApplyError, MaterializedApply } from "@repo/domain/Apply";
import type { Blueprint } from "@repo/domain/Blueprint";
import type { CatalogNotFound } from "@repo/domain/Catalog";
import type {
  CaptureDrift,
  Plan,
  PlanError,
  RepositoryPath,
} from "@repo/domain/Plan";
import type { StackConfig } from "@repo/domain/StackConfig";
import {
  Context,
  type Effect,
  type FileSystem,
  Layer,
  type Path,
} from "effect";
import type * as Digest from "effect/crypto/Digest";
import type * as SecureRandom from "effect/crypto/SecureRandom";
import { ContributionResolver } from "./internal/contributionResolver";
import * as planner from "./internal/planner";
import type { PublicationCandidate } from "./internal/publicationCandidate";
import { RepositoryState } from "./internal/repositoryState";

export { ContributionResolver };

/** A Plan and its invocation-local VFS snapshot for resolving conflict decisions. */
type CapturedPlan = {
  readonly plan: Plan;
  /** Reads the original file from the capture used to resolve the Plan. */
  readonly originalContents: (path: RepositoryPath) => string | undefined;
  /** Materializes changes on a fresh overlay of the captured state. */
  readonly resolve: (
    decisions: Apply["decisions"],
  ) => Effect.Effect<MaterializedApply, ApplyError>;
};

/** A captured checkout whose resolved changes can be published to disk. */
export type CapturedPublication = {
  readonly plan: Plan;
  /** Reads the original file from the capture used to prepare publication. */
  readonly originalContents: (path: RepositoryPath) => string | undefined;
  /** Resolves the overlay and prepares the guarded write batch for publication. */
  readonly resolve: (decisions: Apply["decisions"]) => Effect.Effect<
    {
      readonly preview: MaterializedApply;
      readonly candidate: PublicationCandidate;
    },
    ApplyError
  >;
};

/** Physical identity of the checkout directory captured for host publication. */
export type CheckoutIdentity = {
  readonly device: bigint;
  readonly inode: bigint;
};

type PlanInput = {
  readonly blueprint: Blueprint;
  readonly repositoryRoot: string;
  readonly config: StackConfig;
  readonly configContents?: string;
};

/**
 * Builds a repository-aware Plan for a Blueprint.
 *
 * **When to use**
 *
 * Plan before Apply, then ask the user for one ApplyDecision per conflicted
 * path. Identical Blueprints and repository contents produce identical Plans.
 *
 * **Gotchas**
 *
 * The Plan records a baseline of every path it read. If the repository
 * changes while planning, `build` fails; if it changes before Apply, Apply
 * fails as stale. Plan never decides how to resolve a conflict.
 */
export class Planner extends Context.Service<
  Planner,
  {
    readonly build: (
      input: PlanInput,
    ) => Effect.Effect<Plan, PlanError | CatalogNotFound>;
    /** Captures assessed files for Resolve without rereading them from the host. */
    readonly capture: (
      input: PlanInput,
    ) => Effect.Effect<
      CapturedPlan,
      CaptureDrift | PlanError | CatalogNotFound
    >;
    /** Captures the checkout identity and VFS state for guarded publication. */
    readonly capturePublication: (
      input: PlanInput,
    ) => Effect.Effect<
      CapturedPublication,
      CaptureDrift | PlanError | CatalogNotFound
    >;
  }
>()("@repo/scaffold/Planner") {
  static readonly layer: Layer.Layer<
    Planner,
    never,
    | CatalogReader
    | FileSystem.FileSystem
    | Path.Path
    | Digest.Digest
    | SecureRandom.SecureRandom
  > = Layer.effect(Planner, planner.makePlanner).pipe(
    Layer.provide(ContributionResolver.layer),
    Layer.provide(RepositoryState.layer),
  );
}
