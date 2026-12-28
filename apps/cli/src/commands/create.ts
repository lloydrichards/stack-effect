import { CatalogReader, workspaceToolDefault } from "@repo/catalog/Catalog";
import {
  ModuleId,
  TargetIdentity,
  TargetKind,
  type CatalogSources,
  selectsOfficialCatalog,
} from "@repo/domain/Catalog";
import {
  RecipeProviderStrategy,
  RecipeResolveOptions,
  RecipeSpec,
  type RecipeTargetSpec,
} from "@repo/domain/Recipe";
import {
  defaultsForRuntime,
  type Runtime,
  STACK_CONFIG_SCHEMA_URL,
  StackConfig,
  StackConfigDefaults,
  telemetryFromSignals,
  type TelemetrySignal,
  type TypeScriptVersion,
} from "@repo/domain/StackConfig";
import { BlueprintResolver } from "@repo/scaffold/Blueprint";
import { RecipeResolver } from "@repo/scaffold/Recipe";
import { Array as Arr, Console, Effect, Option, Predicate } from "effect";
import { Command } from "effect/cli";
import {
  catalogFlag,
  dryRunFlag,
  formatFlag,
  lintFlag,
  monorepoFlag,
  noGitFlag,
  packageManagerFlag,
  projectNameArg,
  recipeTargetFlag,
  dependencyBindingFlag,
  rootFlag,
  runtimeFlag,
  runtimeFromFlags,
  showFilesFlag,
  testFlag,
  telemetryFlag,
  trustFlag,
  typescriptFlag,
  yesFlag,
} from "../flags";
import { resolveNameAndRoot } from "../lib/project";
import { decodeRunFlags } from "../lib/runMode";
import { CatalogSelection } from "../service/CatalogSelection";
import { CONFIG_FILENAME, ConfigureService } from "../service/ConfigureService";
import { runScaffold } from "../service/ScaffoldPipeline";

export const buildConfig = (
  projectName: string,
  runtime: Runtime,
  tools: {
    typescript: Option.Option<TypeScriptVersion>;
    telemetry: Option.Option<ReadonlyArray<TelemetrySignal>>;
    monorepo: Option.Option<string>;
    lint: Option.Option<string>;
    format: Option.Option<string>;
    test: Option.Option<string>;
    catalogs: Option.Option<CatalogSources>;
    catalog: CatalogReader["Service"];
  },
  defaults: StackConfig,
): StackConfig => {
  const legacy = defaultsForRuntime(defaults, runtime._tag);

  const catalogDefault = (field: keyof typeof legacy) =>
    workspaceToolDefault(tools.catalog, runtime._tag, field, legacy[field]);

  const tool = (field: "monorepo" | "lint" | "format" | "test") => {
    const value = Option.getOrElse(tools[field], () => catalogDefault(field));

    return value === "" ? undefined : value;
  };

  const version = catalogDefault("typescript");

  return new StackConfig({
    $schema: STACK_CONFIG_SCHEMA_URL,
    name: projectName,
    runtime,
    telemetry: Option.getOrUndefined(
      Option.map(tools.telemetry, telemetryFromSignals),
    ),
    typescript: Option.getOrElse(tools.typescript, () =>
      version === "6" || version === "7" ? version : legacy.typescript,
    ),
    monorepo: tool("monorepo"),
    lint: tool("lint"),
    format: tool("format"),
    test: tool("test"),
    ...Option.match(tools.catalogs, {
      onNone: () => ({}),
      onSome: (sources) => ({ catalogs: sources }),
    }),
  });
};

const buildRecipeSpec = (
  targets: ReadonlyArray<RecipeTargetSpec>,
  includeGit: boolean,
): RecipeSpec =>
  RecipeSpec.make({
    targets: [
      ...(includeGit
        ? [
            {
              target: new TargetIdentity({
                kind: TargetKind.make("workspace"),
                name: "",
              }),
              modules: [ModuleId.make("workspace-devenv-git")],
            },
          ]
        : []),
      ...targets,
    ],
  });

export const create = Command.make(
  "create",
  {
    name: projectNameArg,
    target: recipeTargetFlag,
    bindings: dependencyBindingFlag,
    catalog: catalogFlag,
    root: rootFlag,
    runtime: runtimeFlag,
    packageManager: packageManagerFlag,
    typescript: typescriptFlag,
    monorepo: monorepoFlag,
    lint: lintFlag,
    format: formatFlag,
    test: testFlag,
    telemetry: telemetryFlag,
    noGit: noGitFlag,
    yes: yesFlag,
    trust: trustFlag,
    dryRun: dryRunFlag,
    showFiles: showFilesFlag,
  },
  (flags) =>
    Effect.gen(function* () {
      const { mode } = yield* decodeRunFlags(flags);
      const configure = yield* ConfigureService;
      const recipes = yield* RecipeResolver;
      const defaults = yield* StackConfigDefaults;
      const catalogSelection = yield* CatalogSelection;
      const catalog = yield* CatalogReader;

      if (Option.isNone(flags.name)) {
        return yield* Effect.fail(
          "Project name is required. Use a name such as 'chat-app', or '.' for the resolved --root directory.",
        );
      }

      if (Option.isNone(flags.target)) {
        return yield* Effect.fail(
          "At least one --target is required for non-interactive create.",
        );
      }

      const runtime = yield* runtimeFromFlags(
        flags.runtime,
        flags.packageManager,
        defaults.runtime,
      );

      if (
        flags.noGit &&
        Arr.some(flags.target.value, (target) =>
          Arr.some(
            target.modules,
            (moduleId) => moduleId === "workspace-devenv-husky",
          ),
        )
      ) {
        return yield* Effect.fail(
          "Invalid create options: Husky requires Git; --no-git cannot be used when selecting workspace-devenv-husky.",
        );
      }

      const { projectName, repositoryRoot } = yield* resolveNameAndRoot(
        flags.name.value,
        flags.root,
      );

      const config = buildConfig(
        projectName,
        runtime,
        { ...flags, catalogs: catalogSelection.explicit, catalog },
        defaults,
      );

      // workspace-devenv-git is an official module; custom-only sets bring their own.
      const recipeSpec = buildRecipeSpec(
        flags.target.value,
        !flags.noGit && selectsOfficialCatalog(catalogSelection.sources),
      );

      const selection = yield* recipes.resolve(
        Option.isSome(flags.bindings)
          ? { ...recipeSpec, bindings: flags.bindings.value }
          : recipeSpec,
        RecipeResolveOptions.make({
          config,
          providerStrategy: RecipeProviderStrategy.cases[
            "fail-on-ambiguous"
          ].make({}),
        }),
      );

      const blueprints = yield* BlueprintResolver;
      const blueprint = yield* blueprints.resolve(selection, config);
      const createCommand = recipes.renderCreateCommand({ config, selection });

      const existing = yield* configure.readConfig(repositoryRoot).pipe(
        Effect.asSome,
        Effect.catchTag("MissingConfigError", () => Effect.succeedNone),
      );

      if (Option.isSome(existing)) {
        return yield* Effect.fail(
          `${CONFIG_FILENAME} already exists at ${configure.configPath(
            repositoryRoot,
          )}. This looks like an existing stack-effect project; use 'stack-effect init' and 'stack-effect add' for existing or incremental workflows.`,
        );
      }

      if (Predicate.isTagged(mode, "write")) {
        yield* Console.log(`Create command: ${createCommand}`);
      }

      yield* runScaffold(
        { blueprint, repositoryRoot, config, createCommand },
        mode,
      );
    }),
).pipe(
  Command.withDescription(
    "Create a project. Supply a project name (or . for the current directory) and at least one --target.",
  ),
  Command.withShortDescription("Create a full project in one command"),
  Command.withExamples([
    {
      command:
        "stack-effect create chat-app --target client-react/web:client-react-chat",
      description:
        "Create a full-stack chat app, expanding default targets and required dependencies",
    },
    {
      command:
        "stack-effect create chat-app --dry-run --target client-react/web:client-react-chat",
      description: "Preview a create command without writing files",
    },
  ]),
);
