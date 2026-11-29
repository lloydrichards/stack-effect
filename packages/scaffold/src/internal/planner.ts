import { CatalogReader } from "@repo/catalog/Catalog";
import type { Blueprint } from "@repo/domain/Blueprint";
import {
  CaptureDrift,
  Plan,
  PlanError,
  RepositoryPath,
  repositoryRootPath,
} from "@repo/domain/Plan";
import type { StackConfig } from "@repo/domain/StackConfig";
import { Array as Arr, Effect, SchemaIssue } from "effect";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import type { ContributionResolver } from "../Plan";
import { capturePlan } from "./capturedPlan";
import { resolvePackagePaths } from "./packageOwnership";
import * as PlanAssessment from "./planAssessment";
import type { PlanningIntentPath } from "./planAssessment";
import * as PlanningIntent from "./planningIntent";
import type { RepositoryEntry } from "./repositoryState";
import * as RepositoryState from "./repositoryState";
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
}: {
  planningPaths: ReadonlyArray<PlanningIntentPath>;
  repositoryEntries: ReadonlyArray<RepositoryEntry>;
  baseline: Plan["baseline"];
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
      entry._tag === "file" ? [[entry.path, entry.contents] as const] : [],
    ),
  );
  const outcomes = yield* registerWorkspaceMembers(
    assessedOutcomes,
    existingFiles,
    (baseline.packageOwners ?? []).map((owner) => owner.path),
  );
  const plan = yield* Plan.makeEffect({
    baseline,
    outcomes,
    conflicts: assessedPaths.flatMap(({ assessment }) => assessment.conflicts),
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
export const makePlanner = (contribute: ContributionResolver["Service"]) =>
  Effect.gen(function* () {
    const catalog = yield* CatalogReader;
    const digest = yield* Digest.Digest;
    const random = yield* SecureRandom.SecureRandom;
    const repositoryState = yield* RepositoryState.RepositoryState;

    const assess = Effect.fn("Planner.assess")(function* (
      input: {
        blueprint: Blueprint;
        repositoryRoot: string;
        config: StackConfig;
        configContents?: string;
        guardCheckout?: boolean;
      },
      additionalPaths: ReadonlyArray<RepositoryPath>,
    ) {
      const { blueprint, repositoryRoot, config, configContents } = input;
      const repository = repositoryState.at(repositoryRoot);
      const identity = input.guardCheckout
        ? yield* repository.identity
        : undefined;
      if (input.guardCheckout && identity === undefined) {
        return yield* new PlanError({
          message: "Could not identify the checkout directory for publication",
        });
      }
      const owners = yield* repository.discoverOwners;
      const locations = yield* resolvePackagePaths(blueprint, owners, catalog);
      const normalizedContributions = yield* contribute.resolve(
        blueprint,
        config,
        locations,
      );
      const planningPaths = yield* PlanningIntent.compile(
        normalizedContributions,
      );

      const paths = Arr.dedupe(
        [
          repositoryRootPath,
          ...additionalPaths,
          ...workspaceManifestPaths,
          ...planningPaths.flatMap((planningPath) => [
            planningPath.path,
            ...PlanAssessment.collectAncestorPaths(planningPath.path),
            PlanAssessment.compiledExportConfigPath(planningPath),
          ]),
        ].filter((path) => path !== undefined),
      );
      const initial = yield* repository.capture(paths);
      if (
        configContents !== undefined &&
        additionalPaths.includes(configPath)
      ) {
        const configEntry = initial.entries.find(
          ({ path }) => path === configPath,
        );
        if (
          configEntry?._tag !== "file" ||
          configEntry.contents !== configContents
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
          : yield* repository.capture(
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
      return { ...projection, entries: captured.entries, identity };
    });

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
      capture: (input: Parameters<typeof assess>[0]) =>
        assess(input, [configPath]).pipe(
          Effect.flatMap(({ plan, entries, assessedOutcomes, identity }) =>
            capturePlan(plan, entries, assessedOutcomes, identity),
          ),
          Effect.provideService(Digest.Digest, digest),
          Effect.provideService(SecureRandom.SecureRandom, random),
        ),
    };
  });
