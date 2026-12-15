import { DependencyRole, SupportedRuntime } from "@repo/domain/Catalog";
import { RecipeTargetString } from "@repo/domain/Recipe";
import { StackConfig, TelemetrySignal } from "@repo/domain/StackConfig";
import { Schema } from "effect";
import { ProjectName } from "../app/components/recipe-builder/form";

const Binding = Schema.Struct({
  from: RecipeTargetString.check(
    Schema.makeFilter(
      ({ modules }) =>
        modules.length === 1 || "from must name exactly one module",
    ),
  ),
  role: DependencyRole,
  to: RecipeTargetString.check(
    Schema.makeFilter(
      ({ modules }) =>
        modules.length === 0 || "to must name a target without modules",
    ),
  ),
});

const Config = Schema.Struct({
  runtime: Schema.optionalKey(SupportedRuntime),
  packageManager: Schema.optionalKey(
    Schema.Literals(["bun", "deno", "npm", "pnpm"]),
  ),
  typescript: StackConfig.fields.typescript,
  monorepo: StackConfig.fields.monorepo,
  lint: StackConfig.fields.lint,
  format: StackConfig.fields.format,
  test: StackConfig.fields.test,
  telemetry: Schema.optionalKey(Schema.Array(TelemetrySignal)),
  git: Schema.optionalKey(Schema.Boolean),
});

const recipe = {
  targets: Schema.NonEmptyArray(RecipeTargetString),
  catalogs: Schema.optionalKey(
    Schema.NonEmptyArray(
      Schema.Literals(["official", "labs", "author", "greeting"]),
    ),
  ),
  bindings: Schema.optionalKey(Schema.Array(Binding)),
  config: Schema.optionalKey(Config),
};

/** MDX inputs for a complete create command. Execution switches never enter the recipe URL. */
export const BuilderCommand = Schema.Struct({
  ...recipe,
  name: ProjectName,
  runner: Schema.optionalKey(Schema.Literals(["bunx", "npx", "deno"])),
  flags: Schema.optionalKey(
    Schema.Struct({
      yes: Schema.optionalKey(Schema.Boolean),
      dryRun: Schema.optionalKey(Schema.Boolean),
      showFiles: Schema.optionalKey(Schema.Boolean),
    }).check(
      Schema.makeFilter(
        ({ showFiles, dryRun }) =>
          !showFiles || dryRun === true || "showFiles requires dryRun",
      ),
    ),
  ),
});

/** MDX inputs for the Explorer tree. The name defaults to my-app and Git is opt-in. */
export const ExplorerSelection = Schema.Struct({
  ...recipe,
  name: Schema.optionalKey(ProjectName),
});
