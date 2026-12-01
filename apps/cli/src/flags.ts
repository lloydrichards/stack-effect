import { RecipeTargetString } from "@repo/domain/Recipe";
import { DependencyBinding } from "@repo/domain/Selection";
import {
  type PackageManagerName,
  Runtime,
  type RuntimeName,
} from "@repo/domain/StackConfig";
import { Effect, Option, Schema } from "effect";
import { Argument, Flag } from "effect/cli";

/** `.` or one directory name, which also becomes the package name. */
export const ProjectName = Schema.Trim.check(
  Schema.makeFilter(
    (name) =>
      name === "." ||
      (name !== "" &&
        name !== ".." &&
        !/[/\\]/.test(name) &&
        // A leading dash would parse as a flag where the name becomes a CLI argument.
        !name.startsWith("-")) ||
      "Project name must be '.' or a single directory name without '/', '\\', '..', or a leading '-'",
  ),
);

export const projectNameArg = Argument.String("project-name").pipe(
  Argument.withSchema(ProjectName),
  Argument.optional,
);

export const recipeTargetFlag = Flag.String("target").pipe(
  Flag.withSchema(RecipeTargetString),
  Flag.atLeast(1),
  Flag.optional,
  Flag.withMetavar("<targetKind>/<targetName>:<moduleId>[,...]"),
  Flag.withDescription(
    "Target spec as <targetKind>/<targetName>:<moduleId>[,<moduleId>...]",
  ),
);

export const dependencyBindingFlag = Flag.String("bind-target").pipe(
  Flag.withSchema(Schema.fromJsonString(DependencyBinding)),
  Flag.atLeast(1),
  Flag.optional,
  Flag.withMetavar("<binding-json>"),
  Flag.withDescription("Bind a module's named dependency role to a target"),
);

export const catalogFlag = Flag.String("catalog").pipe(
  Flag.atLeast(1),
  Flag.optional,
  Flag.withMetavar("official|labs|<name>=<url>"),
  Flag.withDescription(
    "Catalog source to load; repeat for several. labs saves the Labs URL as a custom source. init and create save the set to stack.effect.json; other commands must match the saved set",
  ),
);

export const rootFlag = Flag.Directory("root").pipe(
  Flag.optional,
  Flag.withMetavar("<dir>"),
  Flag.withDescription("Root directory of the repository (defaults to cwd)"),
  Flag.withAlias("r"),
);

export const dryRunFlag = Flag.Boolean("dry-run").pipe(
  Flag.withDefault(false),
  Flag.withDescription("Preview changes without writing to disk"),
);

export const showFilesFlag = Flag.Boolean("show-files").pipe(
  Flag.withDefault(false),
  Flag.withDescription("Include generated file contents in a dry-run preview"),
);

export const yesFlag = Flag.Boolean("yes").pipe(
  Flag.withDefault(false),
  Flag.withAlias("y"),
  Flag.withDescription(
    "Skip confirmation prompts (uses defaults where available); runs only official finalize scripts",
  ),
);

export const noGitFlag = Flag.Boolean("no-git").pipe(
  Flag.withDefault(false),
  Flag.withDescription("Skip git repository initialization"),
);

export const trustFlag = Flag.Boolean("trust").pipe(
  Flag.withDefault(false),
  Flag.withDescription(
    "Run all finalize scripts without a prompt, including scripts from custom catalogs",
  ),
);

export const runtimeFlag = Flag.Literals("runtime", [
  "bun",
  "deno",
  "node",
]).pipe(Flag.optional, Flag.withDescription("Runtime to use"));

export const typescriptFlag = Flag.Literals("typescript", ["6", "7"]).pipe(
  Flag.optional,
  Flag.withDescription("TypeScript major version to configure"),
);

export const packageManagerFlag = Flag.Literals("package-manager", [
  "bun",
  "deno",
  "pnpm",
  "npm",
]).pipe(
  Flag.optional,
  Flag.withDescription(
    "Override the default package manager. bun and deno use their own package managers; pnpm/npm imply --runtime node.",
  ),
);

export const monorepoFlag = Flag.String("monorepo").pipe(
  Flag.optional,
  Flag.withDescription("Override the default monorepo tool"),
);

export const lintFlag = Flag.String("lint").pipe(
  Flag.optional,
  Flag.withDescription("Override the default lint tool"),
);

export const formatFlag = Flag.String("format").pipe(
  Flag.optional,
  Flag.withDescription("Override the default format tool"),
);

export const testFlag = Flag.String("test").pipe(
  Flag.optional,
  Flag.withDescription("Override the default test framework"),
);

/** The runtime each --package-manager value implies. */
export const RUNTIME_BY_PACKAGE_MANAGER = {
  bun: Runtime.cases.bun.make({}),
  deno: Runtime.cases.deno.make({}),
  pnpm: Runtime.cases.node.make({ packageManager: "pnpm" }),
  npm: Runtime.cases.node.make({ packageManager: "npm" }),
} satisfies Record<PackageManagerName, Runtime>;

/** Decodes --runtime and --package-manager into one Runtime, falling back to `defaults`. */
export const runtimeFromFlags = Effect.fnUntraced(function* (
  runtime: Option.Option<RuntimeName>,
  packageManager: Option.Option<PackageManagerName>,
  defaults: Runtime,
) {
  if (Option.isSome(packageManager)) {
    const implied = RUNTIME_BY_PACKAGE_MANAGER[packageManager.value];
    if (Option.isSome(runtime) && runtime.value !== implied._tag) {
      return yield* Effect.fail(
        `Invalid create options: --runtime ${runtime.value} conflicts with --package-manager ${packageManager.value}.`,
      );
    }
    return implied;
  }
  if (Option.isNone(runtime) || runtime.value === defaults._tag) {
    return defaults;
  }
  // A runtime without a package manager takes that runtime's own, or pnpm for node.
  return RUNTIME_BY_PACKAGE_MANAGER[
    runtime.value === "node" ? "pnpm" : runtime.value
  ];
});
