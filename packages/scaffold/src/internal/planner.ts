import { CatalogReader } from "@repo/catalog/Catalog";
import type { Apply } from "@repo/domain/Apply";
import type { Blueprint } from "@repo/domain/Blueprint";
import {
  CaptureDrift,
  Plan,
  PlanConflict,
  PlanError,
  RepositoryPath,
  repositoryRootPath,
} from "@repo/domain/Plan";
import type { PackageManagerName, StackConfig } from "@repo/domain/StackConfig";
import { Array as Arr, Context, Effect, Predicate, SchemaIssue } from "effect";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import type { CheckoutIdentity } from "../Plan";
import { capturePlan } from "./capturedPlan";
import { ContributionResolver } from "./contributionResolver";
import { resolvePackagePaths } from "./packageOwnership";
import * as PlanAssessment from "./planAssessment";
import type { PlanningIntentPath } from "./planAssessment";
import * as PlanningIntent from "./planningIntent";
import {
  manifestPathOf,
  orderWrites,
  PublicationCandidate,
} from "./publicationCandidate";
import type { RepositoryEntry } from "./repositoryState";
import * as RepositoryState from "./repositoryState";
import { validateWorkspaceDependencyVersions } from "./workspaceDependencyVersions";
import {
  registerWorkspaceMembers,
  workspaceManifestPaths,
} from "./workspaceMembership";

const configPath = RepositoryPath.make("stack.effect.json");

const formatSchemaIssue = SchemaIssue.makeFormatterDefault();

const assessPlanningPath = Effect.fnUntraced(function* (
  snapshotPaths: ReadonlyMap<string, RepositoryEntry>,
  intent: PlanningIntentPath,
) {
  const snapshotPath = snapshotPaths.get(intent.path);
  const configPath = "stack.effect.json";

  if (
    (intent.path === configPath || intent.path.startsWith(`${configPath}/`)) &&
    snapshotPaths.get(configPath)?.configLink
  ) {
    return yield* new PlanError({
      message: `Symbolic link in repository path ${configPath} is unsupported.`,
    });
  }

  const compiled = yield* PlanAssessment.useCompiledPackageExports(
    intent,
    snapshotPaths,
  );

  const planningPath = PlanAssessment.preserveDenoSqlitePermissions(
    compiled,
    snapshotPath,
  );

  const assessment = yield* PlanAssessment.assess({
    planningPath,
    snapshotPath,
  });

  return { planningPath, assessment };
});

const projectPlan = Effect.fnUntraced(function* ({
  planningPaths,
  repositoryEntries,
  baseline,
  packageManager,
}: {
  planningPaths: ReadonlyArray<PlanningIntentPath>;
  repositoryEntries: ReadonlyArray<RepositoryEntry>;
  baseline: Plan["baseline"];
  packageManager: PackageManagerName;
}) {
  const snapshotPaths = new Map(
    repositoryEntries.map(
      (snapshotPath) => [snapshotPath.path, snapshotPath] as const,
    ),
  );

  const assessedPaths = yield* Effect.forEach(planningPaths, (intent) =>
    assessPlanningPath(snapshotPaths, intent),
  );

  const assessedOutcomes = assessedPaths.map(({ planningPath, assessment }) =>
    PlanAssessment.toPlannedFileOutcome({
      planningPath,
      classification: assessment.classification,
    }),
  );

  const existingFiles = new Map(
    repositoryEntries.flatMap((entry) =>
      Predicate.isTagged(entry, "file")
        ? [[entry.path, entry.contents] as const]
        : [],
    ),
  );

  const conflicts = assessedPaths.flatMap(
    ({ assessment }) => assessment.conflicts,
  );

  if (!conflicts.some(PlanConflict.isAnyOf(["dependencies"]))) {
    yield* validateWorkspaceDependencyVersions({
      outcomes: assessedOutcomes,
      existingFiles,
      packageManager,
    });
  }

  const outcomes = yield* PlanAssessment.settleComposedOutcomes(
    yield* registerWorkspaceMembers(
      assessedOutcomes,
      existingFiles,
      (baseline.packageOwners ?? []).map((owner) => owner.path),
    ),
    existingFiles,
  );

  const plan = yield* Plan.makeEffect({
    baseline,
    outcomes,
    conflicts,
  }).pipe(
    Effect.mapError(
      (cause) =>
        new PlanError({
          message: `Invalid projected Plan: ${formatSchemaIssue(cause)}`,
          cause,
        }),
    ),
  );

  return { plan: plan.toSorted(), assessedOutcomes };
});

/** @internal */
export const makePlanner = Effect.gen(function* () {
  const contribute = yield* ContributionResolver;
  const catalog = yield* CatalogReader;

  const crypto = Context.make(Digest.Digest, yield* Digest.Digest).pipe(
    Context.add(SecureRandom.SecureRandom, yield* SecureRandom.SecureRandom),
  );

  const repositoryState = yield* RepositoryState.RepositoryState;

  const assess = Effect.fn("Planner.assess")(function* (
    input: {
      blueprint: Blueprint;
      repositoryRoot: string;
      config: StackConfig;
      configContents?: string;
    },
    additionalPaths: ReadonlyArray<RepositoryPath>,
    identity?: CheckoutIdentity,
  ) {
    const { blueprint, repositoryRoot, config, configContents } = input;
    const repository = repositoryState.at(repositoryRoot);

    // Assess normalized text. Resolve needs the original bytes when extending a Markdown guide.
    const captureText = (paths: ReadonlyArray<RepositoryPath>) =>
      repository.capture(paths).pipe(
        Effect.map(({ baseline, entries }) => ({
          baseline,
          entries: entries.map((entry): RepositoryEntry =>
            Predicate.isTagged(entry, "file")
              ? {
                  ...entry,
                  contents: PlanAssessment.withoutByteOrderMark(entry.contents),
                }
              : entry,
          ),
        })),
      );

    const owners = yield* repository.discoverOwners;
    const locations = yield* resolvePackagePaths(blueprint, owners, catalog);

    const normalizedContributions = yield* contribute.resolve(
      blueprint,
      config,
      locations,
      owners,
    );

    const entries = yield* PlanningIntent.collectEntries(
      normalizedContributions,
    );

    const paths = Arr.dedupe(
      [
        repositoryRootPath,
        ...additionalPaths,
        ...workspaceManifestPaths,
        ...owners.flatMap((owner) => {
          const manifest = manifestPathOf(owner);

          return [...PlanAssessment.collectAncestorPaths(manifest), manifest];
        }),
        ...entries.flatMap((entry) => [
          entry.path,
          ...PlanAssessment.collectAncestorPaths(entry.path),
          ...PlanningIntent.indexGuidePaths(entry).flatMap((guidePath) => [
            ...PlanAssessment.collectAncestorPaths(guidePath),
            guidePath,
          ]),
          Predicate.isTagged(entry, "packageJsonEntry") &&
          entry.field === "exports"
            ? PlanAssessment.compiledExportConfigPath(entry.path, [entry.value])
            : undefined,
        ]),
      ].filter((path) => path !== undefined),
    );

    const initial = yield* captureText(paths);

    if (configContents !== undefined && additionalPaths.includes(configPath)) {
      const configEntry = initial.entries.find(
        ({ path }) => path === configPath,
      );

      if (
        !Predicate.isTagged(configEntry, "file") ||
        configEntry.contents !==
          PlanAssessment.withoutByteOrderMark(configContents)
      ) {
        return yield* new CaptureDrift({
          message:
            "stack.effect.json changed during planning. Replan and try again.",
        });
      }
    }

    const initialPaths = new Map(
      initial.entries.map((entry) => [entry.path, entry] as const),
    );

    const missingPaths = new Set(
      initial.entries
        .filter(Predicate.isTagged("missing"))
        .map(({ path }) => path),
    );

    const planningPaths = yield* PlanningIntent.compile(
      entries,
      missingPaths,
      initial.entries
        .filter(Predicate.isTagged("file"))
        .map((entry) => entry.path),
      normalizedContributions.knownMarkdownSections,
    );

    const ignorePaths = Arr.dedupe(
      planningPaths.flatMap((intent) =>
        PlanAssessment.compiledExportIgnorePaths(intent, initialPaths),
      ),
    );

    const plannedIgnore = planningPaths.find((intent) =>
      ignorePaths.includes(intent.path),
    );

    if (plannedIgnore !== undefined) {
      return yield* new PlanError({
        message: `Cannot infer packed exports while changing ${plannedIgnore.path}. Apply the pack ignore rules first, then add the export manually if needed.`,
      });
    }

    const captured =
      ignorePaths.length === 0
        ? initial
        : yield* captureText(
            Arr.dedupe([
              ...paths,
              ...ignorePaths.flatMap((path) => [
                ...PlanAssessment.collectAncestorPaths(path),
                path,
              ]),
            ]),
          );

    const layoutChanges = RepositoryState.compare(
      initial.baseline,
      captured.baseline,
    );

    if (layoutChanges.length > 0) {
      return yield* new CaptureDrift({
        message:
          "Repository changed while checking packed exports. Replan and try again.",
      });
    }

    // Keep the owners validated above so drift since validation fails the recheck below.
    const baseline = { ...captured.baseline, packageOwners: owners };

    const projection = yield* projectPlan({
      planningPaths,
      repositoryEntries: captured.entries,
      baseline,
      packageManager: config.packageManagerName,
    });

    const current = yield* repository.capture(
      baseline.paths.map((entry) => entry.path),
    );

    const changes = RepositoryState.compare(baseline, current.baseline);

    if (changes.length > 0) {
      return yield* new CaptureDrift({
        message: `Repository changed during planning: ${changes.map((change) => `${change.path} (${change.kind})`).join(", ")}. Replan and try again.`,
      });
    }

    if (identity !== undefined) {
      const currentIdentity = yield* repository.identity;

      if (
        currentIdentity?.device !== identity.device ||
        currentIdentity.inode !== identity.inode
      ) {
        return yield* new CaptureDrift({
          message:
            "The checkout directory changed during planning. Replan and try again.",
        });
      }
    }

    return { ...projection, entries: current.entries };
  });

  const capture = Effect.fnUntraced(function* (
    input: Parameters<typeof assess>[0],
    identity?: CheckoutIdentity,
  ) {
    const { plan, entries, assessedOutcomes } = yield* assess(
      input,
      [configPath],
      identity,
    );

    const baseline =
      identity === undefined ? plan.baseline : structuredClone(plan.baseline);

    const resolve = yield* capturePlan(
      plan,
      entries,
      assessedOutcomes,
      baseline,
    );

    const originalContents = (path: RepositoryPath) => {
      const entry = entries.find((entry) => entry.path === path);

      return Predicate.isTagged(entry, "file") ? entry.contents : undefined;
    };

    return { plan, baseline, originalContents, resolve };
  }, Effect.provideContext(crypto));

  return {
    build: (input: Parameters<typeof assess>[0]) =>
      assess(
        input,
        input.configContents === undefined ? [] : [configPath],
      ).pipe(
        Effect.map(({ plan }) => plan),
        Effect.catchTag(
          "CaptureDrift",
          ({ message }) => new PlanError({ message }),
        ),
      ),
    capture: Effect.fn("Planner.capture")(function* (
      input: Parameters<typeof assess>[0],
    ) {
      const { plan, originalContents, resolve } = yield* capture(input);

      return {
        plan,
        originalContents,
        resolve: (decisions: Apply["decisions"]) =>
          resolve(decisions).pipe(Effect.map(({ preview }) => preview)),
      };
    }),
    capturePublication: Effect.fn("Planner.capturePublication")(function* (
      input: Parameters<typeof assess>[0],
    ) {
      const identity = yield* repositoryState.at(input.repositoryRoot).identity;

      if (identity === undefined) {
        return yield* new PlanError({
          message: "Could not identify the checkout directory for publication",
        });
      }

      const { plan, baseline, originalContents, resolve } = yield* capture(
        input,
        identity,
      );

      return {
        plan,
        originalContents,
        resolve: (decisions: Apply["decisions"]) =>
          resolve(decisions).pipe(
            Effect.map(({ preview, writes, owners }) => {
              const changed = new Set(writes.map(({ path }) => path));

              const changedOwners = owners.filter((owner) =>
                changed.has(manifestPathOf(owner)),
              );

              const candidate = new PublicationCandidate(
                {
                  baseline,
                  writes: orderWrites(writes, changedOwners),
                  skipped: [...preview.apply.skipped],
                  owners: changedOwners,
                },
                identity,
              );

              return { preview, candidate };
            }),
          ),
      };
    }),
  };
});
