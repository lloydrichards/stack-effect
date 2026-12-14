import {
  CatalogReader,
  workspaceToolDefault,
  workspaceToolOptions,
} from "@repo/catalog/Catalog";
import {
  ModuleCategory,
  ModuleId,
  TargetIdentity,
  TargetKind,
  selectsOfficialCatalog,
  defaultSupportedRuntimes,
} from "@repo/domain/Catalog";
import { RecipeResolveOptions } from "@repo/domain/Recipe";
import {
  defaultsForRuntime,
  Runtime,
  STACK_CONFIG_SCHEMA_URL,
  StackConfigDefaults,
  TelemetrySignal,
  telemetryFromSignals,
  toWorkspaceToolValue,
} from "@repo/domain/StackConfig";
import { BlueprintResolver } from "@repo/scaffold/Blueprint";
import { RecipeResolver } from "@repo/scaffold/Recipe";
import { Confirm, MultiSelect, Select, TextInput } from "@repo/tui";
import {
  Array as Arr,
  Console,
  Effect,
  Option,
  Order,
  Predicate,
  Schema,
} from "effect";
import { Ansi, Box } from "effect-boxes";
import { Command } from "effect/cli";
import {
  catalogFlag,
  dryRunFlag,
  noGitFlag,
  ProjectNameInput,
  projectNameArg,
  rootFlag,
  RUNTIME_BY_PACKAGE_MANAGER,
  runtimeFlag,
  showFilesFlag,
  trustFlag,
  typescriptFlag,
  telemetryFlag,
  yesFlag,
} from "../flags";
import { resolveNameAndRoot } from "../lib/project";
import { askOr, type Confirmation, decodeRunFlags } from "../lib/runMode";
import { CatalogSelection } from "../service/CatalogSelection";
import { ConfigureService, StackConfig } from "../service/ConfigureService";
import { runScaffold } from "../service/ScaffoldPipeline";

const workspaceToolPrompts = (
  catalog: CatalogReader["Service"],
  legacy: ReturnType<typeof defaultsForRuntime>,
  runtimeChoice: Runtime["_tag"],
  confirm: Confirmation,
) => {
  const catalogDefault = (field: keyof typeof legacy) =>
    workspaceToolDefault(catalog, runtimeChoice, field, legacy[field]);

  const version = catalogDefault("typescript");

  const defaultVersion =
    version === "6" || version === "7" ? version : legacy.typescript;

  const prompt = <A extends string | undefined>(
    message: string,
    options: ReadonlyArray<{ title: string; description?: string; value: A }>,
    fallback: A,
  ) => {
    const choices = Arr.sort(
      options,
      Order.mapInput(Order.Number, (option: { value: A }) =>
        option.value === fallback ? 0 : 1,
      ),
    );

    return askOr(confirm, Select({ message, choices }), fallback);
  };

  const choose = (
    field: "monorepo" | "lint" | "format" | "test",
    message: string,
  ) => {
    const fallback = catalogDefault(field);

    const tools = workspaceToolOptions(catalog, field)
      .filter((m) =>
        (m.supportedRuntimes ?? defaultSupportedRuntimes).includes(
          runtimeChoice,
        ),
      )
      .map((m) => ({
        title: m.title,
        description: m.description,
        value: m.configurationValue ?? toWorkspaceToolValue(m.id),
      }));

    return prompt(
      message,
      [...tools, { title: "< skip >", value: undefined }],
      fallback,
    );
  };

  return {
    choose,
    typescript: prompt<"6" | "7">(
      "What TypeScript version will you use?",
      [
        { title: "TypeScript 6", value: "6" },
        { title: "TypeScript 7", value: "7" },
      ],
      defaultVersion,
    ),
  };
};

const moduleChoices = (
  catalog: typeof CatalogReader.Service,
  category: ModuleCategory,
) =>
  catalog.getModules({ category }).map((m) => ({
    title: m.title,
    description: m.description,
    value: m.id,
  }));

// The answers shown for confirmation before the project is created.
const configurationSummary = Effect.fnUntraced(function* (
  config: StackConfig,
  repositoryRoot: string,
  git: boolean,
  dxExtras: ReadonlyArray<string>,
) {
  const configure = yield* ConfigureService;

  return Box.vsep(
    [
      Box.text("Project Configuration").pipe(
        Box.annotate(Ansi.combine(Ansi.bold, Ansi.cyan)),
      ),
      Box.hsep(
        [
          Box.vcat(
            [
              Box.text("Name:"),
              Box.text("Directory:"),
              Box.text("Runtime:"),
              Box.text("Package manager:"),
              Box.text("TypeScript:"),
              Box.text("Monorepo:"),
              Box.text("Lint:"),
              Box.text("Format:"),
              Box.text("Test:"),
              Box.text("Git:"),
              Box.text("DX Extras:"),
              Box.text("Telemetry:"),
              Box.text("Config:"),
            ],
            Box.left,
          ),
          Box.vcat(
            [
              Box.text(config.name),
              Box.text(repositoryRoot),
              Box.text(config.runtimeName),
              Box.text(config.packageManagerName),
              Box.text(config.typescriptVersion),
              Box.text(config.monorepo ?? "none"),
              Box.text(config.lint ?? "none"),
              Box.text(config.format ?? "none"),
              Box.text(config.test ?? "none"),
              Box.text(git ? "yes" : "no"),
              Box.text(dxExtras.length === 0 ? "none" : dxExtras.join(", ")),
              Box.text(
                TelemetrySignal.literals
                  .filter((s) => config.telemetrySignals[s])
                  .join(", ") || "off",
              ),
              Box.text(configure.configPath(repositoryRoot)),
            ],
            Box.left,
          ),
        ],
        1,
        Box.left,
      ).pipe(Box.moveRight(1)),
    ],
    1,
    Box.left,
  );
});

export const init = Command.make(
  "init",
  {
    name: projectNameArg,
    root: rootFlag,
    catalog: catalogFlag,
    yes: yesFlag,
    dryRun: dryRunFlag,
    showFiles: showFilesFlag,
    runtime: runtimeFlag,
    typescript: typescriptFlag,
    telemetry: telemetryFlag,
    noGit: noGitFlag,
    trust: trustFlag,
  },
  (flags) =>
    Effect.gen(function* () {
      const { confirm, mode } = yield* decodeRunFlags(flags);
      const configure = yield* ConfigureService;
      const catalog = yield* CatalogReader;
      const defaults = yield* StackConfigDefaults;
      const catalogSelection = yield* CatalogSelection;

      const devenvChoices = moduleChoices(
        catalog,
        ModuleCategory.make("devenv"),
      );

      if (confirm === "assume-yes" && Option.isNone(flags.name)) {
        return yield* Effect.fail(
          "When using --yes with init, provide a project name as the positional argument.",
        );
      }

      const nameInput = Option.isSome(flags.name)
        ? flags.name.value
        : yield* TextInput({
            message: "What is your project name?",
            validate: (v) =>
              Schema.decodeEffect(ProjectNameInput)(v).pipe(
                Effect.mapError((error) => error.message),
              ),
          });

      const { projectName, repositoryRoot } = yield* resolveNameAndRoot(
        nameInput,
        flags.root,
      );

      const existing = yield* configure.readConfig(repositoryRoot).pipe(
        Effect.asSome,
        Effect.catchTag("MissingConfigError", () => Effect.succeedNone),
      );

      if (Option.isSome(existing)) {
        const initialized = `Project '${existing.value.name}' already initialized in ${repositoryRoot}`;

        if (confirm === "assume-yes") {
          return yield* Effect.fail(
            `${initialized}; re-run without --yes to re-initialize.`,
          );
        }

        yield* Console.log(initialized);

        const reinit = yield* Confirm({
          message: "Re-initialize? This will overwrite stack.effect.json.",
          initial: false,
          label: {
            confirm: "Re-initialize",
            deny: "Cancel",
          },
        });

        if (!reinit) {
          yield* Console.log("Aborted.");

          return;
        }
      }

      const runtimeChoice = Option.isSome(flags.runtime)
        ? flags.runtime.value
        : yield* askOr(
            confirm,
            Select<Runtime["_tag"]>({
              message: "What runtime will you use?",
              choices: [
                { title: "bun", value: "bun" },
                { title: "deno", value: "deno" },
                { title: "node", value: "node" },
              ],
            }),
            "bun",
          );

      const tools = workspaceToolPrompts(
        catalog,
        defaultsForRuntime(defaults, runtimeChoice),
        runtimeChoice,
        confirm,
      );

      const typescript = Option.isSome(flags.typescript)
        ? flags.typescript.value
        : yield* tools.typescript;

      const runtime =
        runtimeChoice === "node"
          ? Runtime.cases.node.make({
              packageManager: yield* askOr(
                confirm,
                Select<"pnpm" | "npm">({
                  message: "What package manager will you use?",
                  choices: [
                    { title: "pnpm", value: "pnpm" },
                    { title: "npm", value: "npm" },
                  ],
                }),
                "pnpm",
              ),
            })
          : RUNTIME_BY_PACKAGE_MANAGER[runtimeChoice];

      const monorepo = yield* tools.choose(
        "monorepo",
        "What monorepo tool will you use?",
      );

      const lint = yield* tools.choose(
        "lint",
        "What will you use for linting?",
      );

      const format = yield* tools.choose(
        "format",
        "What will you use for formatting?",
      );

      const test = yield* tools.choose(
        "test",
        "What test framework will you use?",
      );

      // workspace-devenv-git is an official module; custom-only sets bring their own.
      const git =
        flags.noGit || !selectsOfficialCatalog(catalogSelection.sources)
          ? false
          : yield* askOr(
              confirm,
              Confirm({
                message: "Initialize a git repository?",
                initial: true,
              }),
              true,
            );

      const dxExtras =
        devenvChoices.length === 0
          ? []
          : yield* askOr(
              confirm,
              MultiSelect({
                message: "Developer experience extras (optional)",
                choices: devenvChoices
                  .filter(
                    (choice) =>
                      git || choice.value !== "workspace-devenv-husky",
                  )
                  .map((choice) => ({ ...choice, selected: false })),
              }),
              [],
            );

      const signals = Option.isSome(flags.telemetry)
        ? flags.telemetry.value
        : yield* askOr(
            confirm,
            MultiSelect({
              message: "Telemetry signals (optional)",
              choices: TelemetrySignal.literals.map((value) => ({
                value,
                title: value,
                selected: false,
              })),
            }),
            [],
          );

      const config = new StackConfig({
        $schema: STACK_CONFIG_SCHEMA_URL,
        name: projectName,
        runtime,
        telemetry:
          signals.length > 0 ? telemetryFromSignals(signals) : undefined,
        typescript,
        lint,
        format,
        test,
        monorepo,
        ...Option.match(catalogSelection.explicit, {
          onNone: () => ({}),
          onSome: (sources) => ({ catalogs: sources }),
        }),
      });

      const configBox = yield* configurationSummary(
        config,
        repositoryRoot,
        git,
        dxExtras,
      );

      if (Predicate.isTagged(mode, "write")) {
        const proceed = yield* askOr(
          confirm,
          Confirm({
            message: "Create project?",
            children: configBox,
            initial: true,
          }),
          true,
        );

        if (!proceed) {
          yield* Console.log("Aborted.");

          return;
        }
      }

      const recipe = yield* RecipeResolver;

      const explicitWorkspaceModules = [
        ...(git ? [ModuleId.make("workspace-devenv-git")] : []),
        ...dxExtras.map((moduleId) => ModuleId.make(moduleId)),
      ];

      const selection = yield* recipe.resolve(
        {
          targets:
            explicitWorkspaceModules.length === 0
              ? []
              : [
                  {
                    target: new TargetIdentity({
                      kind: TargetKind.make("workspace"),
                      name: config.name,
                    }),
                    modules: explicitWorkspaceModules,
                  },
                ],
        },
        RecipeResolveOptions.make({
          config,
          providerStrategy: { _tag: "fail-on-ambiguous" },
        }),
      );

      const blueprints = yield* BlueprintResolver;
      const blueprint = yield* blueprints.resolve(selection, config);

      yield* runScaffold({ blueprint, repositoryRoot, config }, mode);
    }),
).pipe(
  Command.withDescription(
    "Scaffold a new Effect project in a subdirectory (or '.' for the current directory). Runs interactively unless --yes is passed.",
  ),
  Command.withShortDescription("Create a new project"),
  Command.withExamples([
    {
      command: "stack-effect init my-app",
      description: "Create a new project in ./my-app interactively",
    },
    {
      command: "stack-effect init . --yes",
      description: "Initialize in the current directory using the folder name",
    },
    {
      command: "stack-effect init my-app --yes --runtime bun --no-git",
      description: "Non-interactive with explicit options",
    },
  ]),
);
