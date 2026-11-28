import { PlanRequest } from "@repo/domain/Plan";
import { StackConfig } from "@repo/domain/StackConfig";
import { BlueprintResolver } from "@repo/scaffold/Blueprint";
import { Finalizer } from "@repo/scaffold/Finalize";
import { Planner } from "@repo/scaffold/Plan";
import { RecipeResolver } from "@repo/scaffold/Recipe";
import {
  Array as Arr,
  Console,
  Context,
  Effect,
  FileSystem,
  Match,
  Option,
  Schema,
  Stream,
} from "effect";
import { Box } from "effect-boxes";
import { Command, Flag } from "effect/cli";
import { Stdio } from "effect/Stdio";
import * as ScaffoldTree from "../components/ScaffoldTree";
import { catalogFlag, rootFlag } from "../flags";
import * as LlmPlan from "../lib/LlmPlan";
import { CatalogSelection, trustNotes } from "../service/CatalogSelection";
import { ConfigureService } from "../service/ConfigureService";

/**
 * Reads a PlanInput from stdin, runs Blueprint → Plan, and outputs structured
 * JSON suitable for LLM consumption.
 *
 * Stdin format:
 * ```json
 * {
 *   "selection": { "targets": [...] },
 *   "config": { "name": "my-app", "runtime": { "_tag": "bun" }, ... }
 * }
 * ```
 *
 * - `config` is optional when `stack.effect.json` exists at `--root`
 * - For greenfield (no existing config), `config` must be provided in stdin
 *
 * Output formats:
 * - `llm` (default): resolved file contents + natural-language edit instructions
 * - `raw`: outcomes/conflicts/finalize with composed operations
 * - `tree`: visual tree summary for human review
 */

const formatFlag = Flag.Literals("format", ["llm", "raw", "tree"]).pipe(
  Flag.optional,
  Flag.withAlias("f"),
  Flag.withDescription("Output format: llm (default), raw, or tree"),
);

const outputFlag = Flag.String("output").pipe(
  Flag.optional,
  Flag.withAlias("o"),
  Flag.withDescription("Write output to a file instead of stdout"),
);

export class ParsedPlanInput extends Context.Service<
  ParsedPlanInput,
  {
    readonly input: PlanRequest;
    readonly config: StackConfig;
  }
>()("ParsedPlanInput") {}

export const parsePlanInput = (root: Option.Option<string>) =>
  Effect.gen(function* () {
    const repositoryRoot = Option.getOrElse(root, () => process.cwd());
    const stdio = yield* Stdio;
    const stdin = yield* stdio.stdin.pipe(Stream.decodeText(), Stream.mkString);
    const input = yield* Schema.decodeEffect(
      Schema.fromJsonString(PlanRequest),
    )(stdin);
    const configure = yield* ConfigureService;
    const saved = yield* configure.readConfig(repositoryRoot).pipe(
      Effect.asSome,
      Effect.catchTag("MissingConfigError", () => Effect.succeedNone),
    );
    const savedCatalogs = Option.flatMap(saved, (config) =>
      Option.fromUndefinedOr(config.catalogs),
    );
    // A stdin config without catalogs keeps the project's saved sources.
    const config = yield* Option.match(Option.fromUndefinedOr(input.config), {
      onNone: () =>
        Effect.fromOption(saved).pipe(
          Effect.mapError(
            () =>
              "No config found. Provide 'config' in stdin or ensure stack.effect.json exists at --root.",
          ),
        ),
      onSome: (stdinConfig) =>
        Effect.succeed(
          stdinConfig.catalogs === undefined && Option.isSome(savedCatalogs)
            ? stdinConfig.withCatalogs(savedCatalogs.value)
            : stdinConfig,
        ),
    });
    return { input, config };
  });

export const plan = Command.make(
  "plan",
  {
    root: rootFlag,
    format: formatFlag,
    output: outputFlag,
    catalog: catalogFlag,
  },
  (flags) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const repositoryRoot = Option.getOrElse(flags.root, () => process.cwd());
      const format = Option.getOrElse(flags.format, () => "llm" as const);

      const { input, config } = yield* ParsedPlanInput;
      const { loaded } = yield* CatalogSelection;
      const sources = loaded.map(({ name, sourceUrl, digest, freshness }) => ({
        name,
        url: sourceUrl,
        digest,
        freshness,
      }));

      const recipes = yield* RecipeResolver;
      const targets = yield* Effect.forEach(input.selection.targets, (target) =>
        Effect.map(
          recipes.resolveTarget(target.identity, config),
          (identity) => ({
            ...target,
            identity:
              target.identity.kind === "workspace" ||
              target.identity.hasExplicitName()
                ? identity
                : target.identity,
          }),
        ),
      );
      const selection = { targets };
      const blueprintResolver = yield* BlueprintResolver;
      const blueprint = yield* blueprintResolver.resolve(selection, config);
      const createCommand = recipes.renderCreateCommand({
        config,
        selection,
      });

      const planner = yield* Planner;
      const planResult = yield* planner.build({
        blueprint,
        repositoryRoot,
        config,
      });

      const finalizer = yield* Finalizer;
      const scripts = yield* finalizer
        .scripts(blueprint, {
          repositoryRoot,
          config,
          baseline: planResult.baseline,
        })
        .pipe(
          Effect.orElseSucceed(
            () =>
              [] as Array<{ label: string; command: string; source?: string }>,
          ),
        );

      const notes = trustNotes(scripts, loaded);
      const finalize = Arr.map(scripts, (script) => ({
        label: script.label,
        command: script.command,
      }));
      const createFinalizeCommand = {
        label: "Create equivalent project",
        command: createCommand,
      };
      const finalizeWithCreateCommand = [createFinalizeCommand, ...finalize];

      const formattedPlan = ScaffoldTree.formatPlan(planResult);
      const tree = Box.renderPlainSync(formattedPlan.tree);

      const summary = Arr.reduce(
        planResult.outcomes,
        { total: 0, create: 0, modify: 0, unchanged: 0, conflict: 0 },
        (acc, outcome) => ({
          ...acc,
          total: acc.total + 1,
          [outcome.classification]: acc[outcome.classification] + 1,
        }),
      );

      const outputText = yield* Match.value(format).pipe(
        Match.when("tree", () =>
          Box.renderPlain(
            Box.vsep(
              [
                Box.hcat(
                  [Box.text(formattedPlan.summary), formattedPlan.tree],
                  Box.left,
                ),
                Box.text(`Create command: ${createCommand}`),
              ],
              1,
              Box.left,
            ),
          ),
        ),
        Match.when("llm", () =>
          Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown))({
            sources,
            notes,
            ...LlmPlan.render({
              outcomes: planResult.outcomes,
              conflicts: planResult.conflicts,
              finalize: finalizeWithCreateCommand,
              summary,
              tree,
            }),
          }),
        ),
        Match.when("raw", () =>
          Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown))({
            sources,
            notes,
            baseline: planResult.baseline,
            outcomes: planResult.outcomes,
            conflicts: planResult.conflicts,
            summary,
            createCommand,
            finalize,
            tree,
          }),
        ),
        Match.exhaustive,
      );

      yield* Option.match(flags.output, {
        onSome: Effect.fnUntraced(function* (outputPath) {
          yield* fs.writeFileString(outputPath, outputText);
          yield* Console.log(`Plan written to ${outputPath}`);
        }),
        onNone: () => Console.log(outputText),
      });
    }),
).pipe(
  Command.withDescription(
    "Read a Selection (and optional config) from stdin, resolve dependencies, and output a structured plan. When stdin omits config, --root must contain stack.effect.json. Designed for LLM and CI consumption.",
  ),
  Command.withShortDescription(
    "(for LLMs) Generate a scaffold plan from stdin",
  ),
  Command.withExamples([
    {
      command:
        'echo \'{"selection":{"targets":[{"identity":{"kind":"server","name":"api"},"modules":[{"id":"server-http-api"}]}]}}\' | stack-effect plan -f raw',
      description: "Output raw plan JSON",
    },
    {
      command:
        'echo \'{"selection":{"targets":[{"identity":{"kind":"client-react","name":"web"},"modules":[{"id":"client-react-http-api"}]}]}}\' | stack-effect plan -f llm',
      description: "LLM-friendly format with resolved file contents",
    },
    {
      command:
        'echo \'{"selection":{"targets":[{"identity":{"kind":"package","name":"domain"},"modules":[{"id":"domain-api-contracts"}]}]}}\' | stack-effect plan -f tree',
      description: "Visual tree summary",
    },
  ]),
);
