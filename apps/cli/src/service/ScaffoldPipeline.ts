import {
  Apply,
  type ApplyError,
  type ApplyResult,
  type MaterializedApply,
  type PublicationError,
} from "@repo/domain/Apply";
import { type Blueprint, BlueprintNode } from "@repo/domain/Blueprint";
import { isCustomCatalogSource } from "@repo/domain/Catalog";
import { FinalizeReport, type FinalizeScript } from "@repo/domain/Finalize";
import { type Plan, PlanConflict } from "@repo/domain/Plan";
import type { StackConfig } from "@repo/domain/StackConfig";
import { Applier } from "@repo/scaffold/Apply";
import { Finalizer } from "@repo/scaffold/Finalize";
import { Planner, type CapturedPublication } from "@repo/scaffold/Plan";
import { Confirm, MultiSelect } from "@repo/tui";
import {
  Array as Arr,
  Console,
  Effect,
  FileSystem,
  Option,
  Path,
  Predicate,
  Result,
  Schema,
  Stream,
} from "effect";
import { Ansi, Box } from "effect-boxes";
import { ConflictDiff } from "../components/ConflictDiff";
import { DryRunPreview } from "../components/DryRunPreview";
import { NextStepsPreview } from "../components/NextStepsPreview";
import * as ScaffoldTree from "../components/ScaffoldTree";
import {
  askOr,
  type Confirmation,
  RunMode,
  type PreviewMode,
  type ScriptPolicy,
  type WriteMode,
} from "../lib/runMode";
import {
  CatalogSelection,
  customSourcesOf,
  needsTrust,
  sourceLabel,
  trustNotes,
} from "./CatalogSelection";
import { CONFIG_FILENAME, ConfigureService } from "./ConfigureService";
import {
  prepareCapturedScaffold,
  prepareFinalize,
  type prepareScaffold,
} from "./ScaffoldPreparation";

class ScaffoldAborted extends Schema.TaggedError<
  ScaffoldAborted,
  { readonly brand: unique symbol }
>()("ScaffoldAborted", {
  message: Schema.String,
  retry: Schema.optional(Schema.Boolean),
}) {}

class DependencyConflict extends Schema.TaggedError<
  DependencyConflict,
  { readonly brand: unique symbol }
>()("DependencyConflict", { message: Schema.String }) {}

class ApplyWriteError extends Schema.TaggedError<
  ApplyWriteError,
  { readonly brand: unique symbol }
>()("ApplyWriteError", {
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}

class FinalizeScriptError extends Schema.TaggedError<
  FinalizeScriptError,
  { readonly brand: unique symbol }
>()("FinalizeScriptError", { message: Schema.String, failed: Schema.Finite }) {}

/** What to scaffold and where; the run mode says how. */
type ScaffoldRequest = {
  readonly configContents?: string;
  readonly guarded?: true;
  readonly blueprint: Blueprint;
  readonly repositoryRoot: string;
  readonly config: StackConfig;
  readonly createCommand?: string | undefined;
};

type PreparedScaffold = Effect.Success<ReturnType<typeof prepareScaffold>>;

/** A prepared write that can materialize any set of decisions in memory before Apply. */
type PreparedWrite = PreparedScaffold & {
  readonly preview: (
    decisions: Apply["decisions"],
  ) => Effect.Effect<MaterializedApply, ApplyError>;
  readonly captured?: CapturedPublication;
};

const heading = (title: string) =>
  Box.text(title).pipe(Box.annotate(Ansi.combine(Ansi.bold, Ansi.cyan)));

const blueprintBoxOf = (blueprint: Blueprint) => {
  const formatted = ScaffoldTree.formatBlueprint(blueprint);

  return Box.vsep([heading(formatted.title), formatted.content], 1, Box.left);
};

const planBoxOf = (plan: Plan) => {
  const formatted = ScaffoldTree.formatPlan(plan);

  return Box.vsep(
    [
      heading(formatted.title),
      Box.text(formatted.summary),
      formatted.tree,
      formatted.legend,
    ],
    1,
    Box.left,
  );
};

const conflictGroupsFrom = (plan: Plan) =>
  Array.from(
    Map.groupBy(plan.conflicts, (conflict) => conflict.path),
    ([path, conflicts]) => ({ path, conflicts }),
  );

type ConflictGroup = ReturnType<typeof conflictGroupsFrom>[number];

const decisionFor = (
  path: ConflictGroup["path"],
  override: boolean,
): Apply["decisions"][number] => ({
  path,
  value: override ? "override" : "skip",
});

/** How a conflict is put to the user: whether to ask, and what the prompt shows. */
type ConflictPrompt<E, R> = {
  readonly confirm: Confirmation;
  readonly planBox: Box.Box<Ansi.AnsiStyle>;
  readonly overrideDiff: (
    path: ConflictGroup["path"],
  ) => Effect.Effect<Box.Box<Ansi.AnsiStyle>, E, R>;
};

const decideConflict = Effect.fnUntraced(function* <E, R>(
  { path, conflicts }: ConflictGroup,
  prompt: ConflictPrompt<E, R>,
) {
  const dependencyConflicts = conflicts.filter(
    PlanConflict.isAnyOf(["dependencies"]),
  );

  if (dependencyConflicts.length > 0) {
    return yield* new DependencyConflict({
      message: `Cannot apply modules with required dependency conflicts at ${path}: ${dependencyConflicts
        .map(
          (conflict) =>
            `${ScaffoldTree.describeDependencyConflict(conflict)}${ScaffoldTree.fromContributors(conflict)}`,
        )
        .join(
          ", ",
        )}. Resolve the dependency versions before applying these modules.`,
    });
  }

  const override = yield* askOr(
    prompt.confirm,
    Effect.flatMap(prompt.overrideDiff(path), (diff) =>
      Confirm({
        message: `Conflict at ${path}: ${conflicts
          .map(
            (conflict) =>
              `${conflict._tag}${ScaffoldTree.fromContributors(conflict)}`,
          )
          .join(", ")}. Override?`,
        children: Box.vsep([diff, prompt.planBox], 1, Box.left),
        initial: false,
      }),
    ),
    false,
  );

  return decisionFor(path, override);
});

const previewScaffold = Effect.fnUntraced(function* (
  request: ScaffoldRequest,
  { showFiles }: PreviewMode,
) {
  const planner = yield* Planner;
  const captured = yield* planner.capture(request);
  const { plan } = captured;
  const scripts = yield* prepareFinalize(request, plan);
  const { loaded } = yield* CatalogSelection;

  const preview = yield* captured.resolve(
    conflictGroupsFrom(plan).map(({ path }) => decisionFor(path, false)),
  );

  yield* Console.log(
    Box.renderPrettySync(
      DryRunPreview({
        width: process.stdout.columns,
        blueprint: ScaffoldTree.formatBlueprint(request.blueprint).content,
        plan: ScaffoldTree.formatPlan(plan),
        changes: {
          apply: preview.apply,
          generatedFiles: showFiles ? preview.files : undefined,
        },
        finalize: { scripts, createCommand: request.createCommand },
      }),
    ),
  );
  yield* Effect.forEach(trustNotes(scripts, loaded), (note) =>
    Console.log(note),
  );
});

// Root scripts are the norm, so only a subfolder is worth showing.
const workdirNote = ({ workdir }: FinalizeScript) =>
  workdir === "." ? "" : `, in ${workdir}`;

const auditLine = (
  script: FinalizeScript,
  loaded: (typeof CatalogSelection.Service)["loaded"],
) =>
  `  ${script.label}: ${script.command} (${script.origin}${workdirNote(script)}${
    isCustomCatalogSource(script.source) && script.source !== undefined
      ? `, ${sourceLabel(loaded, script.source)}`
      : ""
  })`;

const promptForScripts = (
  scripts: ReadonlyArray<FinalizeScript>,
  loaded: (typeof CatalogSelection.Service)["loaded"],
) => {
  const customSources = customSourcesOf(scripts);

  return MultiSelect({
    message: "Finalize scripts to run:",
    // With custom catalogs selected, group by source so provenance is visible.
    groups:
      customSources.length === 0
        ? [
            { key: "finalize", label: "Finalize" },
            { key: "config", label: "Install & Format" },
            { key: "post-finalize", label: "Post-Finalize" },
          ]
        : [
            ...Arr.dedupe(
              scripts.flatMap(({ source }) =>
                source === undefined ? [] : [source],
              ),
            ).map((source) => ({
              key: `source:${source}`,
              label: `From ${sourceLabel(loaded, source)}`,
            })),
            { key: "config", label: "Install & Format" },
          ],
    choices: scripts.map((script) => ({
      // A description shows only on the focused row, so the folder goes in the title.
      title: `${script.command}${workdirNote(script)}`,
      description: script.origin,
      value: script,
      selected: !needsTrust(scripts, loaded),
      group:
        customSources.length === 0 || script.source === undefined
          ? script.phase
          : `source:${script.source}`,
    })),
  });
};

// NOTE: Non-interactive runs still print the script list as an audit trail.
const selectScripts = Effect.fnUntraced(function* (
  scripts: ReadonlyArray<FinalizeScript>,
  policy: ScriptPolicy,
) {
  const { loaded } = yield* CatalogSelection;

  if (policy === "prompt") return yield* promptForScripts(scripts, loaded);

  yield* Console.log("\nFinalize scripts:");
  yield* Effect.forEach(scripts, (script) =>
    Console.log(auditLine(script, loaded)),
  );

  if (policy === "all") return scripts;

  yield* Effect.forEach(trustNotes(scripts, loaded), (note) =>
    Console.error(note),
  );

  return needsTrust(scripts, loaded) ? [] : scripts;
});

const runScript = Effect.fnUntraced(function* (
  script: FinalizeScript,
  repositoryRoot: string,
) {
  const finalizer = yield* Finalizer;
  yield* Console.log(`  [>] ${script.label}: ${script.command}`);
  const execution = yield* finalizer.executeScoped(script, repositoryRoot);

  yield* Stream.runForEach(execution.output, (line) =>
    Console.log(`      ${line}`),
  );

  const result = yield* execution.result;
  yield* Console.log(
    Result.isSuccess(result) ? "  [+] success" : "  [x] failure",
  );

  if (Result.isFailure(result)) {
    yield* Console.log(`      Error: ${result.failure.error}`);
  }

  return result;
}, Effect.scoped);

const runScripts = Effect.fnUntraced(function* (
  scripts: ReadonlyArray<FinalizeScript>,
  repositoryRoot: string,
) {
  yield* Console.log("\nRunning finalize scripts...");

  const results = yield* Effect.forEach(
    scripts,
    (script) => runScript(script, repositoryRoot),
    { concurrency: 1 },
  );

  const report = new FinalizeReport({ results });

  if (report.failed > 0) {
    yield* Console.log(
      `\n${report.failed} finalize script(s) failed. See errors above.`,
    );

    return yield* new FinalizeScriptError({
      message: `${report.failed} finalize script(s) failed.`,
      failed: report.failed,
    });
  }
});

const finalizeScaffold = Effect.fnUntraced(function* (
  request: ScaffoldRequest,
  prepared: PreparedScaffold,
  result: ApplyResult,
  policy: ScriptPolicy,
) {
  const finalizer = yield* Finalizer;
  const { plan, scripts } = prepared;

  const repository = {
    config: request.config,
    repositoryRoot: request.repositoryRoot,
    baseline: plan.baseline,
  };

  const selected =
    scripts.length === 0 ? [] : yield* selectScripts(scripts, policy);

  const selectedScripts = new Set(selected);

  if (selected.length > 0) {
    yield* runScripts(selected, repository.repositoryRoot);
  } else if (scripts.length > 0) {
    yield* Console.log("\nNo finalize scripts selected. Skipping.");
  }

  const catalogSteps = yield* finalizer.collectNextSteps(
    request.blueprint,
    repository,
  );

  const createdRootManifest = result.created.some(
    (path) => path === "package.json",
  );

  if (createdRootManifest) {
    yield* Console.log(
      `Open the project directory at ${request.repositoryRoot}`,
    );
  }

  const { config } = request;

  const devCommand =
    config.runtimeName === "deno"
      ? "deno task dev:all"
      : `${config.packageManagerName} run dev`;

  const steps = createdRootManifest
    ? [`${config.packageManagerName} install`, ...catalogSteps]
    : [...catalogSteps, devCommand];

  yield* Console.log(
    Box.renderPrettySync(
      NextStepsPreview({
        width: process.stdout.columns,
        skippedScripts: scripts
          .filter((script) => !selectedScripts.has(script))
          .map(({ label, command }) => ({ label, command })),
        steps,
      }),
    ),
  );
});

const prepareAddPublication = Effect.fnUntraced(function* (
  request: ScaffoldRequest,
) {
  const planner = yield* Planner;
  const captured = yield* planner.capturePublication(request);
  const scripts = yield* prepareFinalize(request, captured.plan);

  return {
    plan: captured.plan,
    scripts,
    captured,
    preview: (decisions: Apply["decisions"]) =>
      captured.resolve(decisions).pipe(Effect.map(({ preview }) => preview)),
  };
});

const landedLines = (result: ApplyResult) => [
  ...result.created.map((path) => `  Created: ${path}`),
  ...result.modified.map((path) => `  Modified: ${path}`),
];

export const failedLines = (result: ApplyResult) =>
  result.failed.flatMap(({ path, reason, causes }) => [
    `  Failed: ${path}: ${reason}`,
    ...causes.map((cause) => `    Caused by: ${cause}`),
  ]);

const formatPublication = (error: PublicationError) =>
  [
    `${error.message} Finalize did not run.`,
    ...landedLines(error.partialResult),
    ...error.changes.map(({ path, kind }) => `  Changed: ${path} (${kind})`),
    ...failedLines(error.partialResult),
    ...error.unattempted.map((path) => `  Unattempted: ${path}`),
    ...error.directories.map((path) =>
      error.cleanup?.path === path
        ? `  Directory left: ${path} (staging cleanup failed)`
        : `  Directory left: ${path}`,
    ),
    "Replan and try again.",
  ].join("\n");

const writeScaffold = Effect.fnUntraced(function* (
  request: ScaffoldRequest,
  prepared: PreparedWrite,
  mode: WriteMode,
) {
  const applier = yield* Applier;
  const fs = yield* FileSystem.FileSystem;
  const paths = yield* Path.Path;
  const { plan } = prepared;
  const planBox = planBoxOf(plan);
  const groups = conflictGroupsFrom(plan);

  // Matches the width the Confirm prompt clips its children to.
  // oxlint-disable-next-line typescript/no-unnecessary-condition -- Redirected stdout has no columns, despite the Node stream type.
  const promptWidth = (process.stdout.columns ?? 80) - 10;

  // Materializes this path's override alone, so the diff shows exactly what answering yes writes.
  const overrideDiff = Effect.fnUntraced(function* (
    path: ConflictGroup["path"],
  ) {
    const preview = yield* prepared
      .preview(
        groups.map((group) => decisionFor(group.path, group.path === path)),
      )
      .pipe(Effect.result);

    // Skip never needs the override, so a preview failure must leave the prompt open to answer No.
    if (Result.isFailure(preview)) {
      return Box.vcat(
        [
          Box.para(
            `Override cannot be applied to ${path}: ${preview.failure.message}`,
            Box.left,
            promptWidth,
          ),
          Box.text("Answer No to skip this path."),
        ],
        Box.left,
      ).pipe(Box.annotate(Ansi.dim));
    }

    const current = yield* fs
      .readFileString(paths.join(request.repositoryRoot, path))
      .pipe(
        Effect.asSome,
        Effect.catchReason(
          "PlatformError",
          "NotFound",
          () => Effect.succeedNone,
        ),
      );

    return ConflictDiff({
      path,
      current: Option.getOrUndefined(current),
      overridden: preview.success.files.find((file) => file.path === path)
        ?.contents,
      width: promptWidth,
    });
  });

  const decisions = yield* Effect.forEach(groups, (group) =>
    decideConflict(group, { confirm: mode.confirm, planBox, overrideDiff }),
  );

  const resolved = yield* (
    prepared.captured?.resolve(decisions) ?? Effect.undefined
  );

  const confirmation =
    resolved === undefined
      ? planBox
      : Box.text(
          [
            ...resolved.preview.apply.created.map((path) => `Create ${path}`),
            ...resolved.preview.apply.modified.map((path) => `Modify ${path}`),
            ...decisions
              .filter(({ value }) => value === "skip")
              .map(({ path }) => `Skip ${path}`),
          ].join("\n") || "No file changes",
        );

  const proceed = yield* askOr(
    mode.confirm,
    Confirm({
      message: "Apply changes?",
      children: confirmation,
      initial: true,
    }),
    true,
  );

  if (!proceed) {
    yield* Console.log("Aborted.\n\n");

    return yield* new ScaffoldAborted({
      message: "User aborted the scaffold process.",
    });
  }

  const result =
    resolved === undefined
      ? yield* applier.apply({
          apply: new Apply({ plan, decisions }),
          repositoryRoot: request.repositoryRoot,
        })
      : yield* applier
          .publish({
            candidate: resolved.candidate,
            repositoryRoot: request.repositoryRoot,
          })
          .pipe(
            Effect.catchTag(
              "PublicationError",
              (error) =>
                new ApplyWriteError({
                  message: formatPublication(error),
                  // oxlint-disable-next-line anti-slop/no-conditional-empty-object-spread -- Attach a cause only when publication cleanup failed.
                  ...(error.cleanup === undefined
                    ? {}
                    : { cause: error.cleanup.cause }),
                }),
            ),
          );

  yield* Console.log(`\nCreated: ${result.created.length} files`);
  yield* Console.log(`Modified: ${result.modified.length} files`);
  yield* Console.log(`Skipped: ${result.skipped.length} files`);
  const skippedConflicts = decisions.filter(({ value }) => value === "skip");

  if (skippedConflicts.length > 0) {
    yield* Console.log(
      [
        "\nManual Resolution Needed",
        ...skippedConflicts.map(({ path }) => {
          const conflicts = plan.conflicts.filter(
            (conflict) => conflict.path === path,
          );

          const contributors = ScaffoldTree.contributorNames(conflicts);

          const tracerIntegration =
            request.config.telemetrySignals.traces &&
            conflicts.some(
              (conflict) =>
                conflict.contributors.some(
                  ({ moduleId }) => moduleId === "server-telemetry-otlp",
                ) &&
                ((PlanConflict.guards.completeFile(conflict) &&
                  path.endsWith("/src/observability/DevTools.ts")) ||
                  (path.endsWith("/src/index.ts") &&
                    ((PlanConflict.guards.compositionTargetNotFound(conflict) &&
                      conflict.targetVariable === "main" &&
                      conflict.functionName === "pipe") ||
                      (PlanConflict.guards.requiredCallMismatch(conflict) &&
                        conflict.targetVariable === "ServerLayers" &&
                        conflict.functionName === "Layer.mergeAll")))),
            );

          const source =
            contributors.length === 0
              ? ""
              : ` (from ${contributors.join(", ")})`;

          return `  ${path}${source}${tracerIntegration ? " — compose the existing tracer with the OTLP tracer" : ""}`;
        }),
      ].join("\n"),
    );
  }

  if (result.failed.length > 0) {
    return yield* new ApplyWriteError({
      message: [
        `Apply failed to write ${result.failed.length} file(s). Finalize did not run.`,
        ...landedLines(result),
        ...failedLines(result),
      ].join("\n"),
    });
  }

  // init and create save the config only now, so a declined or failed Apply leaves none behind.
  if (request.guarded !== true) {
    const configure = yield* ConfigureService;
    yield* configure.writeConfig(request.repositoryRoot, request.config).pipe(
      Effect.mapError(
        (cause) =>
          new ApplyWriteError({
            message: [
              `Could not write ${CONFIG_FILENAME} after Apply. Finalize did not run.`,
              ...landedLines(result),
            ].join("\n"),
            cause,
          }),
      ),
    );
    yield* Console.log(`\nWritten ${CONFIG_FILENAME}`);
  }

  yield* finalizeScaffold(request, prepared, result, mode.scripts);
});

export const runScaffold = Effect.fn("ScaffoldPipeline.run")(function* (
  request: ScaffoldRequest,
  mode: RunMode,
) {
  const modules = request.blueprint.nodes.filter(
    BlueprintNode.guards["attached-module"],
  );

  const exporters = modules.filter(
    (node) => node.moduleId === "server-telemetry-otlp",
  );

  if (exporters.length > 0) {
    const enabled = Object.values(request.config.telemetrySignals).some(
      Boolean,
    );

    yield* Console.log(
      `OTLP exporter targets: ${exporters.map((node) => node.targetId).join(", ")}` +
        (enabled
          ? ""
          : " (inactive). Enable signals in stack.effect.json and re-add the exporter."),
    );
  } else if (
    modules.some((node) => node.moduleId === "workspace-telemetry-lgtm")
  ) {
    yield* Console.log(
      "Local Grafana selected. No OTLP exporter target in this selection.",
    );
  }

  if (Predicate.isTagged(mode, "write") && request.guarded !== true) {
    const proceed = yield* askOr(
      mode.confirm,
      Confirm({
        message: "Continue with these changes?",
        children: blueprintBoxOf(request.blueprint),
        initial: true,
      }),
      true,
    );

    if (!proceed) {
      yield* Console.log("Lets try again.\n\n");

      return yield* new ScaffoldAborted({
        message: "User aborted the scaffold process.",
        retry: true,
      });
    }
  }

  return yield* RunMode.match(mode, {
    preview: (preview) => previewScaffold(request, preview),
    write: Effect.fnUntraced(function* (write) {
      const prepared =
        request.guarded !== true
          ? yield* prepareCapturedScaffold(request)
          : yield* prepareAddPublication(request);

      return yield* writeScaffold(request, prepared, write);
    }),
  });
});
