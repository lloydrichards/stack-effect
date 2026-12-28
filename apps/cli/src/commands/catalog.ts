import { CatalogReader } from "@repo/catalog/Catalog";
import { Apply, ApplyError } from "@repo/domain/Apply";
import type { Blueprint } from "@repo/domain/Blueprint";
import {
  type ModuleDefinition,
  ModuleDependency,
  ModuleId,
  type SupportedOn,
  TargetIdentity,
  TargetKind,
} from "@repo/domain/Catalog";
import {
  RecipeProviderStrategy,
  parseRecipeTargetSpecs,
  RecipeResolveOptions,
  type RecipeTargetSpec,
} from "@repo/domain/Recipe";
import {
  defaultsForRuntime,
  StackConfig,
  StackConfigDefaults,
  toTypeScriptModuleId,
  toWorkspaceModuleId,
} from "@repo/domain/StackConfig";
import { Applier } from "@repo/scaffold/Apply";
import { BlueprintResolver } from "@repo/scaffold/Blueprint";
import { Finalizer } from "@repo/scaffold/Finalize";
import { ContributionResolver, Planner } from "@repo/scaffold/Plan";
import { RecipeResolver } from "@repo/scaffold/Recipe";
import { buildEntry } from "@stack-effect/author/Build";
import {
  Array as Arr,
  Console,
  DateTime,
  Effect,
  FileSystem,
  Logger,
  Option,
  Order,
  Path,
  pipe,
  Predicate,
  Result,
  Schema,
  Stream,
} from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { ChildProcess } from "effect/process";
import { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";
import {
  formatFlag,
  monorepoFlag,
  recipeTargetFlag,
  RUNTIME_BY_PACKAGE_MANAGER,
  rootFlag,
  runtimeFlag,
  typescriptFlag,
} from "../flags";
import { selectionFromFlags } from "../lib/catalogSources";
import { failedLines } from "../service/ScaffoldPipeline";
import { commandServicesLayer } from "../services";

const defaultWorkspaceRoot = "workspace/catalog-built";

const workspaceRootFlag = rootFlag.pipe(
  Flag.withDescription(
    `Generated workspace directory (defaults to ${defaultWorkspaceRoot})`,
  ),
);

const manifestFileName = ".catalog-build-manifest.json";

const defaultTargetNames = new Map<string, string>([
  ["server", "api"],
  ["cloudflare-worker", "api"],
  ["client-react", "react-web"],
  ["client-foldkit", "app"],
  ["docs", ""],
  ["server-mcp", ""],
  ["cli", "app"],
  ["package", "domain"],
]);

const ManifestContributor = Schema.Struct({
  origin: Schema.Literals(["target", "module"]),
  targetKey: Schema.String,
  moduleId: Schema.optional(Schema.String),
  contributionTag: Schema.String,
});

type ManifestContributor = typeof ManifestContributor.Type;

const ManifestFile = Schema.Struct({
  path: Schema.String,
  contributors: Schema.Array(ManifestContributor),
});

type ManifestFile = typeof ManifestFile.Type;

const CatalogWorkspaceManifest = Schema.Struct({
  generatedAt: Schema.String,
  command: Schema.String,
  files: Schema.Array(ManifestFile),
});

type CatalogWorkspaceManifest = typeof CatalogWorkspaceManifest.Type;

const CatalogWorkspaceManifestFromJsonString = Schema.fromJsonString(
  CatalogWorkspaceManifest,
  { space: 2 },
);

class WorkspaceCommandFailed extends Schema.TaggedError<
  WorkspaceCommandFailed,
  { readonly brand: unique symbol }
>()("WorkspaceCommandFailed", {
  command: Schema.String,
  cause: Schema.Defect(),
}) {
  override get message(): string {
    return `Workspace command failed: ${this.command}`;
  }
}

class WorkspaceValidationFailed extends Schema.TaggedError<
  WorkspaceValidationFailed,
  { readonly brand: unique symbol }
>()("WorkspaceValidationFailed", {
  command: Schema.String,
  exitCode: Schema.Finite,
}) {
  override get message(): string {
    return `Workspace validation failed: ${this.command} exited with code ${this.exitCode}.`;
  }
}

class WorkspaceResetRefused extends Schema.TaggedError<
  WorkspaceResetRefused,
  { readonly brand: unique symbol }
>()("WorkspaceResetRefused", { root: Schema.String }) {
  override get message(): string {
    return `Refusing to reset ${this.root}: it is neither an empty folder nor a generated catalog workspace with ${manifestFileName}. If it is a broken workspace, delete it by hand and run reset again.`;
  }
}

const byTargetKey = Order.mapInput(
  Order.String,
  (target: { identity: TargetIdentity }) => target.identity.toKey(),
);

const byManifestPath = Order.mapInput(
  Order.String,
  (file: ManifestFile) => file.path,
);

const targetIdentityFrom = (
  supportedOn: SupportedOn,
  moduleId: string,
  targetDefaults: ReadonlyMap<TargetKind, string | undefined>,
) =>
  Predicate.isTagged(supportedOn, "identity")
    ? supportedOn.identity
    : new TargetIdentity({
        kind: supportedOn.kind,
        // Generic package starters need their own authoring package, away from domain content.
        name:
          supportedOn.kind === "package"
            ? moduleId.replace(/^package-/, "")
            : (defaultTargetNames.get(supportedOn.kind) ??
              targetDefaults.get(supportedOn.kind) ??
              supportedOn.kind),
      });

type WorkspaceTarget = {
  identity: TargetIdentity;
  modules: Set<ModuleId>;
  capabilities: Set<string>;
  excluded: Set<ModuleId>;
};

const excludeProviderDependents = (
  modules: ReadonlyArray<ModuleDefinition>,
  targets: Iterable<WorkspaceTarget>,
) => {
  // A hard dependency on the same target would reattach a skipped provider.
  const dependents = Map.groupBy(
    modules.flatMap(({ id, dependencies }) =>
      dependencies
        .filter(ModuleDependency.guards["required-module"])
        .filter(({ target }) => target === "self")
        .map(({ moduleId }) => ({ required: moduleId, dependent: id })),
    ),
    ({ required }) => required,
  );

  // Visiting newly excluded modules also handles indirect dependencies.
  for (const target of targets) {
    for (const excluded of target.excluded) {
      for (const { dependent } of dependents.get(excluded) ?? []) {
        target.modules.delete(dependent);
        target.excluded.add(dependent);
      }
    }
  }
};

const buildWorkspaceSelection = Effect.fn("catalog.workspace.buildSelection")(
  function* (
    config: StackConfig,
    targetSpecs: Option.Option<ReadonlyArray<RecipeTargetSpec>>,
  ) {
    const catalog = yield* CatalogReader;
    const recipes = yield* RecipeResolver;

    if (Option.isSome(targetSpecs)) {
      const targets = yield* parseRecipeTargetSpecs(targetSpecs.value);

      return yield* recipes.resolve(
        {
          targets: Arr.map(targets, (target) => ({
            target: target.target,
            modules: target.modules,
          })),
        },
        RecipeResolveOptions.make({
          config,
          providerStrategy: RecipeProviderStrategy.cases[
            "fail-on-ambiguous"
          ].make({}),
        }),
      );
    }

    const targets = new Map<string, WorkspaceTarget>();

    const ensureTarget = (identity: TargetIdentity) => {
      const key = identity.toKey();
      const current = targets.get(key);

      if (current) return current;

      const next = {
        identity,
        modules: new Set<ModuleId>(),
        capabilities: new Set<string>(),
        excluded: new Set<ModuleId>(),
      };

      targets.set(key, next);

      return next;
    };

    const supportedTargetKinds = new Map<TargetKind, string | undefined>();

    for (const targetKind of catalog.getTargetKinds()) {
      const definition = yield* catalog.getTarget(targetKind);

      if (
        definition.supportedRuntimes !== undefined &&
        !definition.supportedRuntimes.includes(config.runtime._tag)
      )
        continue;
      supportedTargetKinds.set(targetKind, definition.defaultName);
      ensureTarget(
        new TargetIdentity({
          kind: targetKind,
          name:
            targetKind === "workspace"
              ? "catalog-built"
              : (defaultTargetNames.get(targetKind) ??
                definition.defaultName ??
                targetKind),
        }),
      );
    }

    const initDefaultModules = [
      ModuleId.make(toTypeScriptModuleId(config.typescriptVersion)),
      ...(config.monorepo === undefined
        ? []
        : [ModuleId.make(toWorkspaceModuleId("tool", config.monorepo))]),
      ...(config.lint === undefined
        ? []
        : [ModuleId.make(toWorkspaceModuleId("lint", config.lint))]),
      ...(config.format === undefined
        ? []
        : [ModuleId.make(toWorkspaceModuleId("format", config.format))]),
      ...(config.test === undefined
        ? []
        : [ModuleId.make(toWorkspaceModuleId("tool", config.test))]),
    ];

    const initTarget = ensureTarget(
      new TargetIdentity({
        kind: TargetKind.make("workspace"),
        name: "catalog-built",
      }),
    );

    for (const moduleId of initDefaultModules) {
      initTarget.modules.add(moduleId);
    }

    const modules = catalog
      .getModules()
      .filter(
        (module) =>
          module.supportedRuntimes === undefined ||
          module.supportedRuntimes.includes(config.runtime._tag),
      );

    const placements = modules.flatMap((module) =>
      module.supportedOn
        .filter(
          (supportedOn) =>
            !Predicate.isTagged(supportedOn, "kind") ||
            supportedOn.kind !== "workspace",
        )
        .map((supportedOn) => ({ module, supportedOn })),
    );

    // The first module to provide a capability on a target wins it.
    for (const { module, supportedOn } of placements) {
      const identity = targetIdentityFrom(
        supportedOn,
        module.id,
        supportedTargetKinds,
      );

      if (!supportedTargetKinds.has(identity.kind)) continue;
      const target = ensureTarget(identity);
      const provides = module.provides ?? [];

      if (provides.some((capability) => target.capabilities.has(capability))) {
        target.excluded.add(module.id);
        continue;
      }

      target.modules.add(module.id);

      for (const capability of provides) {
        target.capabilities.add(capability);
      }
    }

    excludeProviderDependents(modules, targets.values());

    return yield* recipes.resolve(
      {
        targets: Array.from(targets.values())
          .sort(byTargetKey)
          .map((target) => ({
            target:
              target.identity.kind !== "package" &&
              target.identity.kind !== "workspace" &&
              target.identity.name ===
                supportedTargetKinds.get(target.identity.kind)
                ? new TargetIdentity({ kind: target.identity.kind, name: "" })
                : target.identity,
            modules: Array.from(target.modules).sort(Order.String),
          })),
      },
      RecipeResolveOptions.make({
        config,
        providerStrategy: RecipeProviderStrategy.cases["first-provider"].make(
          {},
        ),
      }),
    );
  },
);

const buildManifest = Effect.fn("catalog.workspace.buildManifest")(function* ({
  blueprint,
  config,
}: {
  blueprint: Blueprint;
  config: StackConfig;
}) {
  const resolver = yield* ContributionResolver;
  const normalized = yield* resolver.resolve(blueprint, config);

  const contributions = [
    ...normalized.targets.flatMap((target) =>
      target.contributions.map((contribution) => ({
        path: contribution.path,
        contributor: ManifestContributor.make({
          origin: "target",
          targetKey: target.targetKey,
          contributionTag: contribution._tag,
        }),
      })),
    ),
    ...normalized.modules.flatMap((module) =>
      module.contributions.map((contribution) => ({
        path: contribution.path,
        contributor: ManifestContributor.make({
          origin: "module",
          targetKey: module.targetKey,
          moduleId: module.moduleId,
          contributionTag: contribution._tag,
        }),
      })),
    ),
  ];

  const manifestFiles = Array.from(
    Map.groupBy(contributions, ({ path }) => path),
    ([path, entries]) =>
      ManifestFile.make({
        path,
        contributors: entries.map(({ contributor }) => contributor),
      }),
  ).sort(byManifestPath);

  const now = yield* DateTime.now;

  return CatalogWorkspaceManifest.make({
    generatedAt: DateTime.formatIso(now),
    command: "stack-effect catalog workspace reset",
    files: manifestFiles,
  });
});

const annotationFor = (file: ManifestFile) => {
  const sourceLines = pipe(
    file.contributors,
    Arr.map((contributor) =>
      contributor.origin === "module"
        ? `${contributor.targetKey}#${contributor.moduleId}:${contributor.contributionTag}`
        : `${contributor.targetKey}:${contributor.contributionTag}`,
    ),
  );

  const body = [
    "Generated from stack-effect catalog. Edit this workspace, then use git diff to port changes back.",
    `Catalog contributors: ${sourceLines.join(", ")}`,
  ];

  if (
    file.path.endsWith(".ts") ||
    file.path.endsWith(".tsx") ||
    file.path.endsWith(".js") ||
    file.path.endsWith(".jsx")
  ) {
    return Option.some(`${body.map((line) => `// ${line}`).join("\n")}\n\n`);
  }

  if (file.path.endsWith(".css")) {
    return Option.some(
      `/*\n${body.map((line) => ` * ${line}`).join("\n")}\n */\n\n`,
    );
  }

  if (file.path.endsWith(".html")) {
    return Option.some(
      `<!--\n${body.map((line) => `  ${line}`).join("\n")}\n-->\n`,
    );
  }

  return Option.none();
};

const annotateWorkspace = Effect.fn("catalog.workspace.annotate")(function* ({
  repositoryRoot,
  manifest,
}: {
  repositoryRoot: string;
  manifest: CatalogWorkspaceManifest;
}) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  yield* Effect.forEach(
    manifest.files,
    (file) =>
      Effect.gen(function* () {
        const annotation = annotationFor(file);

        if (Option.isNone(annotation)) return;

        const filePath = path.join(repositoryRoot, file.path);
        const contents = yield* fs.readFileString(filePath).pipe(Effect.option);

        if (
          Option.isNone(contents) ||
          contents.value.startsWith(annotation.value)
        ) {
          return;
        }

        yield* fs.writeFileString(
          filePath,
          `${annotation.value}${contents.value}`,
        );
      }),
    { concurrency: 1 },
  );
});

const runGit = Effect.fnUntraced(function* (
  cwd: string,
  args: ReadonlyArray<string>,
) {
  const spawner = yield* ChildProcessSpawner;

  const command = ChildProcess.make("git", [...args], {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
  });

  const exitCode = yield* spawner.exitCode(command).pipe(
    Effect.mapError(
      (cause) =>
        new WorkspaceCommandFailed({
          command: `git ${args.join(" ")}`,
          cause,
        }),
    ),
  );

  if (exitCode !== 0) {
    return yield* new WorkspaceCommandFailed({
      command: `git ${args.join(" ")}`,
      cause: `Process exited with code ${exitCode}`,
    });
  }
});

const gitOutput = Effect.fn("gitOutput")(function* (
  cwd: string,
  args: ReadonlyArray<string>,
) {
  const spawner = yield* ChildProcessSpawner;

  const command = ChildProcess.make("git", [...args], {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
  });

  return yield* spawner.string(command, { includeStderr: true }).pipe(
    Effect.mapError(
      (cause) =>
        new WorkspaceCommandFailed({
          command: `git ${args.join(" ")}`,
          cause,
        }),
    ),
  );
});

const runCommandCapture = (
  cwd: string,
  commandName: string,
  args: ReadonlyArray<string>,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const spawner = yield* ChildProcessSpawner;

      const command = ChildProcess.make(commandName, [...args], {
        cwd,
        stdout: "pipe",
        stderr: "pipe",
      });

      const handle = yield* spawner.spawn(command).pipe(
        Effect.mapError(
          (cause) =>
            new WorkspaceCommandFailed({
              command: `${commandName} ${args.join(" ")}`,
              cause,
            }),
        ),
      );

      const [stdout, stderr, exitCode] = yield* Effect.all([
        Stream.mkString(Stream.decodeText(handle.stdout)),
        Stream.mkString(Stream.decodeText(handle.stderr)),
        handle.exitCode,
      ]).pipe(
        Effect.mapError(
          (cause) =>
            new WorkspaceCommandFailed({
              command: `${commandName} ${args.join(" ")}`,
              cause,
            }),
        ),
      );

      return { exitCode, stdout, stderr };
    }),
  );

const runValidationCommand = Effect.fn(
  "catalog.workspace.runValidationCommand",
)(function* (
  repositoryRoot: string,
  commandName: string,
  args: ReadonlyArray<string>,
) {
  const commandText = `${commandName} ${args.join(" ")}`;
  yield* Console.log(`$ ${commandText}`);

  const { exitCode, stdout, stderr } = yield* runCommandCapture(
    repositoryRoot,
    commandName,
    args,
  );

  if (stdout.trim().length > 0) yield* Console.log(stdout.trimEnd());

  if (stderr.trim().length > 0) yield* Console.log(stderr.trimEnd());

  if (exitCode !== 0) {
    return yield* new WorkspaceValidationFailed({
      command: commandText,
      exitCode,
    });
  }
});

const linkWorkspacePackages = Effect.fn("catalog.workspace.linkPackages")(
  function* (repositoryRoot: string) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const packagesRoot = path.join(repositoryRoot, "packages");

    const packageNames = yield* fs
      .readDirectory(packagesRoot)
      .pipe(Effect.orElseSucceed(Arr.empty<string>));

    const scopeRoot = path.join(repositoryRoot, "node_modules", "@repo");

    yield* fs.makeDirectory(scopeRoot, { recursive: true });
    yield* Effect.forEach(
      packageNames,
      (packageName) =>
        Effect.gen(function* () {
          const linkPath = path.join(scopeRoot, packageName);

          if (yield* fs.exists(linkPath)) return;
          yield* fs
            .symlink(path.join(packagesRoot, packageName), linkPath)
            .pipe(
              Effect.mapError(
                (error) =>
                  new WorkspaceCommandFailed({
                    command: `link @repo/${packageName}`,
                    cause: error,
                  }),
              ),
            );
        }),
      { concurrency: 1 },
    );
  },
);

const runFinalizeScripts = Effect.fn("catalog.workspace.runFinalizeScripts")(
  function* ({
    blueprint,
    config,
    repositoryRoot,
  }: {
    blueprint: Blueprint;
    config: StackConfig;
    repositoryRoot: string;
  }) {
    const finalizer = yield* Finalizer;

    const scripts = yield* finalizer.scripts(blueprint, {
      config,
      repositoryRoot,
    });

    yield* Effect.forEach(
      scripts,
      (script) =>
        Effect.scoped(
          Effect.gen(function* () {
            yield* Console.log(`$ ${script.command}`);

            const { output, result } = yield* finalizer.executeScoped(
              script,
              repositoryRoot,
            );

            yield* Stream.runForEach(output, Console.log);
            const scriptResult = yield* result;

            return yield* Result.match(scriptResult, {
              onSuccess: () => Effect.void,
              onFailure: ({ error }) =>
                new WorkspaceCommandFailed({
                  command: script.command,
                  cause: error,
                }),
            });
          }),
        ),
      { concurrency: 1 },
    );
  },
);

const reset = Command.make(
  "reset",
  {
    format: formatFlag,
    root: workspaceRootFlag,
    target: recipeTargetFlag,
    runtime: runtimeFlag,
    typescript: typescriptFlag,
    monorepo: monorepoFlag,
  },
  (flags) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const defaults = yield* StackConfigDefaults;

      const runtime = Option.getOrElse(
        flags.runtime,
        () => defaults.runtimeName,
      );

      const runtimeDefaults = defaultsForRuntime(defaults, runtime);

      const repositoryRoot = path.resolve(
        Option.getOrElse(flags.root, () => defaultWorkspaceRoot),
      );

      // Only delete a missing, empty, or previously generated workspace.
      const refused = new WorkspaceResetRefused({ root: repositoryRoot });
      const manifestPath = path.join(repositoryRoot, manifestFileName);

      const isSymlink = (target: string) =>
        fs.readLink(target).pipe(
          Effect.as(true),
          Effect.orElseSucceed(() => false),
        );

      // Cleanup through a symlinked root would delete inside its target.
      if (yield* isSymlink(repositoryRoot)) {
        return yield* refused;
      }

      const entries = yield* fs.readDirectory(repositoryRoot).pipe(
        Effect.catchReasons("PlatformError", {
          NotFound: () => Effect.succeed<ReadonlyArray<string>>([]),
          BadResource: () => refused,
        }),
      );

      if (
        entries.length > 0 &&
        !(
          entries.includes(manifestFileName) &&
          !(yield* isSymlink(manifestPath)) &&
          (yield* fs.stat(manifestPath)).type === "File"
        )
      ) {
        return yield* refused;
      }

      // Remove the marker last so a delete that fails partway leaves the folder resettable.
      yield* Effect.forEach(
        [
          ...entries.filter((entry) => entry !== manifestFileName),
          ...entries.filter((entry) => entry === manifestFileName),
        ],
        (entry) =>
          fs.remove(path.join(repositoryRoot, entry), { recursive: true }),
        { discard: true },
      );
      yield* fs.makeDirectory(repositoryRoot, { recursive: true });
      // Mark the folder before Apply so a failed or interrupted reset stays resettable.
      yield* fs.writeFileString(manifestPath, "", { flag: "wx" });

      const config = new StackConfig({
        name: "catalog-built",
        runtime:
          RUNTIME_BY_PACKAGE_MANAGER[runtime === "node" ? "pnpm" : runtime],
        typescript: Option.getOrElse(
          flags.typescript,
          () => runtimeDefaults.typescript,
        ),
        lint: runtimeDefaults.lint,
        format: Option.getOrElse(flags.format, () => runtimeDefaults.format),
        test: runtimeDefaults.test,
        monorepo: Option.getOrElse(
          flags.monorepo,
          () => runtimeDefaults.monorepo,
        ),
      });

      const selection = yield* buildWorkspaceSelection(config, flags.target);
      const blueprintResolver = yield* BlueprintResolver;
      const blueprint = yield* blueprintResolver.resolve(selection, config);
      const planner = yield* Planner;

      const plan = yield* planner.build({
        blueprint,
        repositoryRoot,
        config,
      });

      const applier = yield* Applier;

      const result = yield* applier.apply({
        apply: new Apply({ plan, decisions: [] }),
        repositoryRoot,
      });

      if (result.failed.length > 0) {
        return yield* new ApplyError({
          message: [
            `Catalog workspace apply failed for ${result.failed.length} path(s); fix the cause and run reset again.`,
            ...failedLines(result),
          ].join("\n"),
        });
      }

      const manifest = yield* buildManifest({ blueprint, config });
      yield* annotateWorkspace({ repositoryRoot, manifest });

      const encodedManifest = yield* Schema.encodeEffect(
        CatalogWorkspaceManifestFromJsonString,
      )(manifest);

      yield* fs.writeFileString(manifestPath, `${encodedManifest}\n`);

      yield* runGit(repositoryRoot, ["init", "--initial-branch=main"]);
      yield* runFinalizeScripts({ blueprint, config, repositoryRoot });
      yield* Console.log(
        "Finalize complete; run catalog workspace validate for post-format format/lint/type-check results.",
      );

      yield* runGit(repositoryRoot, ["add", "."]);
      yield* runGit(repositoryRoot, [
        "-c",
        "user.name=stack-effect",
        "-c",
        "user.email=stack-effect@example.invalid",
        "commit",
        "-m",
        "catalog workspace baseline",
      ]);
      yield* linkWorkspacePackages(repositoryRoot);

      yield* Console.log(`Catalog workspace reset at ${repositoryRoot}`);
      yield* Console.log(`Created: ${result.created.length}`);
      yield* Console.log(`Modified: ${result.modified.length}`);
    }),
).pipe(
  Command.provide(
    commandServicesLayer(selectionFromFlags(Option.none(), Effect.succeedNone)),
  ),
  Command.withShortDescription("Rebuild the generated catalog workspace"),
  Command.withDescription(
    "Reset deletes the contents of a recognized generated workspace, including local edits. Save your changes first. It refuses unrelated nonempty directories. After rebuilding, it commits a Git baseline.",
  ),
);

const diff = Command.make("diff", { root: workspaceRootFlag }, (flags) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;

    const repositoryRoot = path.resolve(
      Option.getOrElse(flags.root, () => defaultWorkspaceRoot),
    );

    const output = yield* gitOutput(repositoryRoot, ["diff"]);
    yield* Console.log(output.trimEnd());
  }),
).pipe(
  Command.withShortDescription("Inspect generated catalog changes"),
  Command.withDescription(
    "Print git diff for the generated catalog workspace.",
  ),
);

const validate = Command.make(
  "validate",
  { root: workspaceRootFlag },
  (flags) =>
    Effect.gen(function* () {
      const path = yield* Path.Path;

      const repositoryRoot = path.resolve(
        Option.getOrElse(flags.root, () => defaultWorkspaceRoot),
      );

      const fs = yield* FileSystem.FileSystem;

      const denoWorkspace = yield* fs
        .exists(path.join(repositoryRoot, "deno.json"))
        .pipe(Effect.orElseSucceed(() => false));

      if (denoWorkspace) {
        yield* Effect.forEach(
          ["type-check:all", "test:all", "build:all"],
          (task) =>
            runValidationCommand(repositoryRoot, "deno", ["task", task]),
          { concurrency: 1 },
        );

        return;
      }

      yield* Effect.forEach(
        [
          ["run", "format:check"],
          ["run", "lint"],
          ["run", "type-check"],
        ] as const,
        (args) => runValidationCommand(repositoryRoot, "bun", args),
        { concurrency: 1 },
      );
    }),
).pipe(
  Command.withShortDescription("Validate the generated catalog workspace"),
  Command.withDescription(
    "In a Deno workspace, run deno task type-check:all, test:all, and build:all. Otherwise, use Bun to run format:check, lint, and type-check.",
  ),
);

const workspace = Command.make("workspace").pipe(
  Command.withSubcommands([reset, diff, validate]),
  Command.withShortDescription("Manage the generated catalog workspace"),
  Command.withDescription(
    "Create and inspect an editable generated catalog workspace.",
  ),
);

const build = Command.make(
  "build",
  {
    entry: Argument.String("entry"),
  },
  ({ entry }) =>
    buildEntry(entry).pipe(
      Effect.provideService(Logger.LogToStderr, true),
      Effect.flatMap((result) => Console.log(result.json.trimEnd())),
    ),
).pipe(
  Command.withShortDescription("Build a catalog entry"),
  Command.withDescription(
    "Run the catalog entry and write the validated v1 catalog JSON to standard output.",
  ),
  Command.withExamples([
    {
      command: "stack-effect catalog build registry.ts > catalog.json",
      description: "Build the entry in the current directory",
    },
  ]),
);

export const catalog = Command.make("catalog").pipe(
  Command.withSubcommands([build, workspace]),
  Command.withShortDescription("Maintain the scaffold catalog"),
  Command.withDescription("Catalog maintenance helper commands."),
);
