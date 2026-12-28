/**
 * Describe the files and edits a target or module contributes to a project.
 * The catalog build reads templates with `copy` and runs generators from `file`.
 * The scaffolder resolves project settings and applies edits from `packageJson`,
 * `typescript`, and `jsxSlot` to the selected targets.
 */
import {
  type Effect,
  Function,
  type FileSystem,
  type Path,
  type PlatformError,
  Struct,
} from "effect";
import type { BuildRoot } from "./Build";
import type { ContributionInput } from "./Define";
import {
  clause,
  conditional,
  flag,
  setting,
  type Clause,
} from "./internal/conditions";
import {
  brand,
  contributionInput,
  templateRef,
  type Opaque,
  type ServicesOf,
} from "./internal/contract";
import {
  EditDescriptor,
  groupEdits,
  readSource,
  type ManifestField,
  type RuntimeBodies,
} from "./internal/render";

/**
 * A reference to a UTF-8 file whose text the catalog build embeds in a
 * contribution field. {@link template} creates a reference relative to the
 * catalog root.
 */
export type TemplateRef = {
  readonly _tag: "TemplateRef";
  /** The source path relative to the catalog root, or a file URL from `templates`. */
  readonly url: string;
  /** Set to `"root"` when `url` is a path relative to the catalog root. */
  readonly relativeTo?: "root";
};

export {
  /**
   * Checks whether a value has the `"TemplateRef"` tag and a string `url`.
   * The catalog build checks the path and reads the file later.
   */
  isTemplateRef,
} from "./internal/contract";

/**
 * Returns a reference to a UTF-8 file for a contribution field such as
 * `previousContents` or the body of a Markdown section.
 *
 * **Details**
 *
 * The build resolves `source` against the catalog root, embeds the file text,
 * and records the source path in the field's provenance. A path that resolves
 * outside the root fails the build, even through a symlink.
 *
 * **Example**
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * // Replace the previous .gitignore automatically if the developer kept it intact.
 * const ignore = Catalog.copy("templates/workspace/_gitignore", ".gitignore", {
 *   previousContents: Catalog.template("templates/workspace/_gitignore.before-references"),
 * })
 * ```
 */
export const template = (source: string): TemplateRef =>
  templateRef({
    url: source,
    relativeTo: "root",
  });

/**
 * Returns a function that resolves template paths against a base URL.
 * New catalogs use {@link template} for fields, {@link copy} for whole files,
 * or {@link readText} to read input for a file generator.
 *
 * **Gotchas**
 *
 * A directory URL needs a trailing slash, as in
 * `templates(new URL("../templates/", import.meta.url))`. Without the slash,
 * URL resolution treats the last segment as a file name. The build reads the
 * resulting file only when it resolves the reference.
 *
 * @deprecated Use `template`, `copy`, or `readText` with a path relative to the catalog root.
 */
export const templates =
  (base: URL | string) =>
  (path: string): TemplateRef =>
    templateRef({
      url: new URL(path, base).href,
    });

/**
 * The project's JavaScript runtime. A target or module can limit these
 * choices with `supportedRuntimes`.
 */
export type RuntimeName = "bun" | "node" | "deno";

/**
 * Text that depends on the selected project, such as {@link packageName}.
 * Calling `toString()` produces template syntax that the scaffolder resolves
 * when it plans the project.
 */
export type ProjectText = Opaque<"project-text"> & { toString(): string };

/**
 * A string or a {@link ProjectText} value for a file or package entry.
 * Strings can also contain Stack Effect tokens such as `{{stack:projectName}}`.
 */
export type Text = string | ProjectText;

/**
 * Returns inline text that the scaffolder selects by project runtime.
 * Each runtime needs a value. A `null` value contributes no text.
 *
 * **When to use**
 *
 * Use `byRuntime` for part of a file or a package entry. {@link when} controls
 * a group of edits. A {@link file} generator can render a whole file for each
 * runtime with `ctx.config.byRuntime`.
 *
 * **Details**
 *
 * The build keeps the non-null choices in declaration order within one
 * contribution. If a package entry's name resolves to an empty string, the
 * scaffolder skips the entry. An empty value alone keeps the entry.
 *
 * **Example**
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * // Omit the dev script on Deno.
 * const name = Catalog.byRuntime({ bun: "dev", node: "dev", deno: null })
 * const command = Catalog.byRuntime({
 *   bun: "bun run src/index.ts",
 *   node: "node src/index.ts",
 *   deno: null,
 * })
 * const dev = Catalog.packageJson().script(name, command)
 * ```
 */
export const byRuntime = (
  values: Readonly<Record<RuntimeName, Text | null>>,
): ProjectText => {
  const text = Object.entries(values)
    .map(([runtime, value]) =>
      value === null ? "" : conditional(String(value), `runtime=${runtime}`),
    )
    .join("");

  return { [brand]: "project-text", toString: () => text };
};

/**
 * An edit that the catalog build turns into one or more contributions.
 * For a file generator, `E` describes its possible failures and `R` names
 * the services the catalog author must provide.
 */
export type GeneratedEdit<E, R> = EditDescriptor<E, R>;

/**
 * One item in a target's or module's `contributions` list. It can be a
 * v1 contribution object or the result of a helper such as {@link copy}.
 */
export type Edit<E = never, R = never> =
  | ContributionInput
  | GeneratedEdit<E, R>;

/**
 * An ordered list of {@link Edit} values. A single list can include file
 * generators that need different services.
 */
export type EditList = ReadonlyArray<Edit<unknown, unknown>>;

type ErrorOf<T> = T extends GeneratedEdit<infer E, unknown> ? E : never;

/**
 * The edits returned by {@link when} or `Catalog.forEach`. The group keeps
 * the combined error and service types of the original edits.
 */
export type Grouped<L extends EditList> = ReadonlyArray<
  Edit<ErrorOf<L[number]>, ServicesOf<L[number]>>
>;

/**
 * The file variants that `ctx.config.byRuntime` returns to a {@link file}
 * generator. The build publishes one file contribution per variant, and the
 * scaffolder selects the one for the project's runtime.
 */
export type RuntimeFileBody = Opaque<"runtime-file-body"> & RuntimeBodies;

/**
 * Failures from a file generator's `ctx.config.byRuntime` call. The build
 * reports each failed runtime with the file destination and the original cause.
 */
export type RuntimeVariantErrors<E> = {
  readonly _tag: "RuntimeVariantErrors";
  readonly failures: ReadonlyArray<{
    readonly runtime: RuntimeName;
    readonly cause: E;
  }>;
};

/**
 * The context a {@link file} generator receives during the catalog build.
 * `root` is the absolute path to the catalog directory.
 *
 * **Details**
 *
 * `config.byRuntime` calls the renderer once per supported runtime, starting
 * with Bun, then Node, then Deno. If the target or module omits `supportedRuntimes`,
 * the build renders Bun and Node. A runtime condition from {@link when}
 * narrows the list before rendering.
 */
export type FileContext = {
  readonly root: string;
  readonly config: {
    /** Renders each variant from a function that returns text. */
    byRuntime(
      render: (runtime: RuntimeName) => string,
    ): Effect.Effect<RuntimeFileBody>;
    /** Runs an Effect per variant and collects failures by runtime. */
    byRuntime<E, R>(
      render: (runtime: RuntimeName) => Effect.Effect<string, E, R>,
    ): Effect.Effect<
      RuntimeFileBody,
      [E] extends [never] ? never : RuntimeVariantErrors<E>,
      R
    >;
  };
};

/**
 * Input to {@link file}. The catalog build accepts text directly, runs an
 * Effect that produces the text, or passes a {@link FileContext} to a generator
 * that returns the Effect.
 */
export type Contents<E, R> =
  | Text
  | Effect.Effect<Text | RuntimeFileBody, E, R>
  | ((ctx: FileContext) => Effect.Effect<Text | RuntimeFileBody, E, R>);

/**
 * Defines a file at a workspace-relative destination. Use {@link targetPath}
 * for a file inside the selected target.
 *
 * **Details**
 *
 * After validating the declarations, the catalog build runs the generator
 * and embeds its output. The scaffolder resolves project tokens in that text.
 * For a file that needs no processing during the build, {@link copy} accepts
 * a source path directly.
 *
 * **Example**
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 * import { Effect } from "effect"
 *
 * const command = {
 *   bun: "bun src/hello.ts",
 *   node: "node src/hello.ts",
 *   deno: "deno run src/hello.ts",
 * }
 *
 * const guide = Catalog.file(
 *   Catalog.targetPath("RUN.md"),
 *   Effect.fnUntraced(function* (ctx) {
 *     // Read the guide once, then substitute the command for each supported runtime.
 *     const text = yield* Catalog.readText("templates/RUN.md")
 *     return yield* ctx.config.byRuntime((runtime) => text.replace("COMMAND", command[runtime]))
 *   }),
 * )
 * ```
 */
export const file = <E = never, R = never>(
  destination: string,
  contents: Contents<E, R>,
): NoInfer<GeneratedEdit<E, R>> =>
  new EditDescriptor({ destination, contents });

/**
 * Rules for creating or replacing a file during scaffolding. By default the
 * scaffolder creates missing files and replaces files whose contents differ.
 * {@link copyAll} and {@link copyFiles} apply the same rules to each file.
 *
 * **Gotchas**
 *
 * Setting both `createOnly` and `existingOnly` always skips the file.
 * Supplying `previousContents` enables conflict checks even if
 * `conflictOnModify` is `false`.
 */
export type CopyOptions = {
  /** Creates a missing file unless a regular file contribution supplies it. */
  readonly createOnly?: boolean;
  /** Skips the copy if the destination is missing. */
  readonly existingOnly?: boolean;
  /** Reports a conflict when the copy would change an existing file. */
  readonly conflictOnModify?: boolean;
  /** Allows automatic replacement when the file still matches this earlier text. */
  readonly previousContents?: string | TemplateRef;
};

const copiedFile = (
  source: string,
  destination: string,
  options: CopyOptions,
): ContributionInput =>
  contributionInput.file({
    path: destination,
    contents: template(source),
    ...Struct.pick(options, [
      "createOnly",
      "existingOnly",
      "conflictOnModify",
      "previousContents",
    ]),
  });

/**
 * Copies one UTF-8 file from the catalog to a destination in the generated
 * workspace. The build resolves `source` against the catalog root and embeds
 * the text. The scaffolder resolves tokens in the destination and contents.
 *
 * **Example**
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * // Keep an existing greeting in the selected target.
 * const greeting = Catalog.copy("templates/hello.ts", Catalog.targetPath("src/hello.ts"), {
 *   createOnly: true,
 * })
 * ```
 */
export const copy = (
  source: string,
  destination: Text,
  options: CopyOptions = {},
): GeneratedEdit<never, never> =>
  new EditDescriptor(copiedFile(source, String(destination), options));

/**
 * Returns a destination relative to the selected target. For a target in
 * `apps/web`, the scaffolder resolves `targetPath("src/app.tsx")` to
 * `apps/web/src/app.tsx`.
 */
export const targetPath = (relative: string): string =>
  `{{stack:targetPath}}/${relative}`;

const mirror = (directory: string, options: CopyOptions, relative?: string) =>
  new EditDescriptor<never, never>({
    directory: directory.replace(/^(?:\.\/)+|\/+$/g, ""),
    destination: "{{stack:targetPath}}",
    relative,
    file: (source, path) => copiedFile(source, targetPath(path), options),
  });

/**
 * Copies every file under a catalog directory into the selected target,
 * preserving paths relative to that directory.
 *
 * **Details**
 *
 * The build searches `directory` under the catalog root, including subdirectories
 * and dotfiles. It expands this single edit into one contribution per file,
 * sorted by full relative path with `/` separators.
 *
 * **Gotchas**
 *
 * The build rejects an empty tree, symlinks, special files, and invalid UTF-8.
 * Use {@link copyFiles} to select files or control their order.
 *
 * **Example**
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * // Keep any existing files in the target.
 * const contributions = [
 *   Catalog.copyAll("templates/package-ai-core", { createOnly: true }),
 * ]
 * ```
 */
export const copyAll = (
  directory: string,
  options: CopyOptions = {},
): GeneratedEdit<never, never> => mirror(directory, options);

/**
 * Returns one copy edit per listed file, in list order. The scaffolder keeps
 * each file's path relative to `directory` inside the selected target.
 *
 * **Details**
 *
 * The build reads only the listed UTF-8 files under the catalog directory.
 * File names use `/` separators and cannot contain `.` or `..` path segments.
 * Use {@link copy} to rename a file or {@link copyAll} for the entire tree.
 *
 * **Example**
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * const contributions = [
 *   ...Catalog.copyFiles("templates/catalog", ["README.md", "scripts/build.ts"], {
 *     createOnly: true,
 *   }),
 *   Catalog.packageJson().script("build", "bun scripts/build.ts"),
 * ]
 * ```
 */
export const copyFiles = (
  directory: string,
  files: ReadonlyArray<string>,
  options: CopyOptions = {},
): ReadonlyArray<GeneratedEdit<never, never>> =>
  files.map((relative) => mirror(directory, options, relative));

/**
 * Reads a UTF-8 file relative to the catalog root for use in a {@link file}
 * generator. The Effect fails with a `PlatformError` if the path resolves
 * outside the root, the file cannot be read, or its contents are invalid UTF-8.
 */
export const readText = (
  source: string,
): Effect.Effect<
  string,
  PlatformError.PlatformError,
  BuildRoot | FileSystem.FileSystem | Path.Path
> => readSource(source);

/**
 * A test of the project's settings for {@link when}, such as
 * `User.runtime.is("bun")` or `User.telemetry.metrics`.
 */
export type Condition = Opaque<"condition"> & { readonly [clause]: Clause };

/**
 * A project setting that can appear in generated text. Calling `is(value)`
 * returns a {@link Condition} for {@link when}.
 */
export type Setting<T extends string> = ProjectText & {
  /** Matches a project whose setting equals `value`. */
  is(value: T): Condition;
};

/**
 * Project settings the scaffolder resolves when planning edits. A setting
 * such as `User.runtime` works as text or as a comparison with `.is("bun")`.
 * The telemetry flags are conditions that {@link when} accepts directly.
 *
 * **Example**
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * const metrics = Catalog.when(Catalog.User.telemetry.metrics, [
 *   Catalog.file(Catalog.targetPath("metrics-runtime.txt"), Catalog.User.runtime),
 * ])
 * ```
 */
export const User = {
  runtime: setting<RuntimeName>("runtime"),
  packageManager: setting<"bun" | "npm" | "pnpm" | "deno">("packageManager"),
  typescript: setting<"6" | "7">("typescript"),
  lint: setting("lint"),
  format: setting("format"),
  test: setting("test"),
  monorepo: setting("monorepo"),
  telemetry: {
    metrics: flag("telemetryMetrics"),
    logs: flag("telemetryLogs"),
    traces: flag("telemetryTraces"),
  },
} as const;

/**
 * Returns a group of edits that the scaffolder applies only when the
 * project's settings match the condition. The edits keep their original order.
 *
 * **Details**
 *
 * Pass the edits directly or pipe them into `when(condition)`.
 * A runtime condition also limits which files the catalog build reads or
 * generates. If the target or module excludes that runtime, the build skips
 * the group.
 *
 * **Gotchas**
 *
 * In v1, only files and `package.json` entries support `.is(...)` comparisons.
 * Each edit can have one comparison and one telemetry flag. The build rejects
 * a comparison that would wrap a conditional file path or package entry name
 * in another condition.
 *
 * **Example**
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * const contributions = Catalog.when(Catalog.User.runtime.is("bun"), [
 *   Catalog.file(Catalog.targetPath("bunfig.toml"), "[run]\nbun = true\n"),
 *   Catalog.packageJson().script("dev", "bun --watch src/hello.ts"),
 * ])
 * ```
 */
export function when<const L extends EditList>(
  condition: Condition,
  edits: L,
): Grouped<L>;

/**
 * Returns a function that applies the condition to an edit list, as in
 * `pipe(edits, when(User.telemetry.metrics))`.
 */
export function when(
  condition: Condition,
): <const L extends EditList>(edits: L) => Grouped<L>;

export function when(
  condition: Condition,
  edits?: EditList,
): EditList | ((items: EditList) => EditList) {
  const apply = (items: EditList) => groupEdits(condition[clause], items);

  return edits === undefined ? apply : apply(edits);
}

/**
 * Helpers from {@link packageJson} for a single manifest. Each call returns
 * one entry to include in a target's or module's `contributions`.
 */
export type PackageEdits = {
  /** Maps a package subpath such as `"./Api"` to a file in `exports`. */
  export(name: string, value: Text): GeneratedEdit<never, never>;
  /** Adds a command under `scripts`. */
  script(name: Text, command: Text): GeneratedEdit<never, never>;
  /** Adds a package and version under `dependencies`. */
  dependency(name: Text, version: Text): GeneratedEdit<never, never>;
  /** Adds a local package to `dependencies` using `workspaceDependency`. */
  workspace(name: Text): GeneratedEdit<never, never>;
  /** Adds a package and version under `devDependencies`. */
  devDependency(name: Text, version: Text): GeneratedEdit<never, never>;
};

/**
 * Returns helpers for editing the selected target's `package.json`.
 * An explicit path is relative to the workspace root, so
 * `packageJson("package.json")` edits the root manifest.
 *
 * **Details**
 *
 * `pkg.workspace(name)` is shorthand for `pkg.dependency(name, workspaceDependency)`.
 * This entry alone never selects the target or module that provides the package.
 *
 * **Example**
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * const pkg = Catalog.packageJson()
 * const root = Catalog.packageJson("package.json")
 * const contributions = [
 *   pkg.workspace("@repo/domain"),
 *   pkg.script("build", "tsc"),
 *   root.devDependency("typescript", "^6.0.0"),
 * ]
 * ```
 */
export const packageJson = (
  destination = targetPath("package.json"),
): PackageEdits => {
  const entry = (
    field: ManifestField,
    name: Text,
    value: Text,
  ): GeneratedEdit<never, never> =>
    new EditDescriptor({ destination, field, name, value });

  return {
    export: (name, value) => entry("exports", name, value),
    script: (name, command) => entry("scripts", name, command),
    dependency: (name, version) => entry("dependencies", name, version),
    workspace: (name) => entry("dependencies", name, workspaceDependency),
    devDependency: (name, version) => entry("devDependencies", name, version),
  };
};

/**
 * The selected target's package name. The scaffolder resolves this value
 * for each target, as in `file(targetPath("name.txt"), packageName)`.
 */
export const packageName: ProjectText = {
  [brand]: "project-text",
  toString: () => "{{stack:packageName}}",
};

/**
 * The version range for a local package. The scaffolder uses `"*"` for npm
 * and `"workspace:*"` for Bun, pnpm, and Deno. The `workspace` method on
 * {@link PackageEdits} uses this value for regular dependencies.
 *
 * **Example**
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * const pkg = Catalog.packageJson()
 * const tools = pkg.devDependency("@repo/tools", Catalog.workspaceDependency)
 * ```
 */
export const workspaceDependency: ProjectText = {
  [brand]: "project-text",
  toString: () => "{{stack:workspaceDependency}}",
};

/**
 * An import for {@link typescript} or {@link jsxSlot}. The `from` field is
 * the module specifier as it appears in the destination file. A default
 * binding can stand alone or accompany named imports or a namespace import.
 */
export type SourceImport = { readonly from: string } & (
  | {
      readonly named: ReadonlyArray<string>;
      readonly default?: string;
      readonly namespace?: never;
    }
  | {
      readonly default: string;
      readonly named?: never;
      readonly namespace?: never;
    }
  | {
      readonly namespace: string;
      readonly default?: string;
      readonly named?: never;
    }
);

const sourceImport = (source: SourceImport) =>
  Struct.renameKeys(
    Struct.pick(source, ["from", "named", "default", "namespace"]),
    {
      from: "moduleSpecifier",
      named: "namedImports",
      default: "defaultImport",
      namespace: "namespaceImport",
    },
  );

/**
 * Edits to a function call in a TypeScript file. The scaffolder finds the
 * variable named by `target` and looks for `call` in its initializer.
 * For `const Model = S.Struct({})`, `target` is `"Model"` and `call` is `"S.Struct"`.
 *
 * **Details**
 *
 * By default, `callArgument` appends an argument. If the call takes a single
 * array literal, the scaffolder appends an element to that array.
 * `objectField` adds a property to the first object literal argument.
 *
 * **Gotchas**
 *
 * With `afterArgument`, the outer call must contain the specified expression
 * exactly once. A different argument after that expression causes a conflict
 * unless `allowFollowingArguments` is `true`.
 */
export type TypeScriptEdits = {
  /** Adds an expression to the call and imports the requested bindings. */
  callArgument(options: {
    readonly target: string;
    readonly call: string;
    /** TypeScript source for the new argument. */
    readonly argument: string | TemplateRef;
    /** Requires a sibling variable's call to match one of the allowed argument lists. */
    readonly requiredCall?: NonNullable<
      Extract<ContributionInput, { _tag: "ts-call-arg" }>["requiredCall"]
    >;
    /** Inserts the argument immediately after this expression in the outer call. */
    readonly afterArgument?: string;
    /** Preserves later arguments. Requires `afterArgument`. */
    readonly allowFollowingArguments?: true;
  }): GeneratedEdit<never, never>;
  /** Adds a property to the call's first object literal argument. */
  objectField(options: {
    readonly target: string;
    readonly call: string;
    readonly field: string;
    /** TypeScript source for the property value. */
    readonly value: string | TemplateRef;
  }): GeneratedEdit<never, never>;
};

/**
 * Returns helpers that share a destination file and an import across
 * TypeScript edits. Each call to `objectField` or `callArgument` produces a
 * separate contribution. Omitting the import makes only `objectField` available.
 *
 * **Example**
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * const main = Catalog.typescript(Catalog.targetPath("src/main.ts"), {
 *   from: "./features/rest",
 *   namespace: "Rest",
 * })
 * // Both edits use the same Rest namespace import.
 * const contributions = [
 *   main.objectField({
 *     target: "Model",
 *     call: "S.Struct",
 *     field: "rest",
 *     value: "Rest.Model",
 *   }),
 *   main.callArgument({
 *     target: "Message",
 *     call: "S.Union",
 *     argument: "Rest.GotMessage",
 *   }),
 * ]
 * ```
 */
export function typescript(path: string, source: SourceImport): TypeScriptEdits;

/**
 * Returns an `objectField` helper for a field that needs no new import.
 */
export function typescript(path: string): Pick<TypeScriptEdits, "objectField">;

export function typescript(
  path: string,
  source?: SourceImport,
): TypeScriptEdits | Pick<TypeScriptEdits, "objectField"> {
  const objectField: TypeScriptEdits["objectField"] = ({
    target,
    call,
    field,
    value,
  }) =>
    new EditDescriptor(
      contributionInput["ts-object-field"]({
        path,
        targetVariable: target,
        functionName: call,
        field,
        value,
        ...(source && { import: sourceImport(source) }),
      }),
    );

  if (source === undefined) return { objectField };

  return {
    objectField,
    callArgument: (options) =>
      new EditDescriptor(
        contributionInput["ts-call-arg"]({
          path,
          targetVariable: options.target,
          functionName: options.call,
          ...Struct.pick(options, [
            "requiredCall",
            "afterArgument",
            "allowFollowingArguments",
          ]),
          argument: options.argument,
          import: sourceImport(source),
        }),
      ),
  };
}

/**
 * The marker and markup for {@link jsxSlot}. Supplying `from` and `name`
 * imports a named component. To insert custom JSX, supply `content` with
 * an optional {@link SourceImport} in `import`.
 */
export type JsxSlotOptions = {
  /** The identifier after `@slot:` in the JSX comment. */
  readonly slot: string;
} & (
  | {
      readonly from: string;
      readonly name: string;
      /** Overrides the default `<Name />` markup, for example to pass props. */
      readonly content?: string | TemplateRef;
      readonly import?: never;
    }
  | {
      readonly content: string | TemplateRef;
      readonly import?: SourceImport;
      readonly name?: never;
      readonly from?: never;
    }
);

/**
 * Inserts JSX after a marker such as `@slot:components` in a JSX comment.
 * The scaffolder keeps the marker and adds new elements in contribution order.
 * A missing marker causes a conflict.
 *
 * **Example**
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * // Import RestCard and insert <RestCard /> after the @slot:components comment.
 * const card = Catalog.jsxSlot(Catalog.targetPath("src/app.tsx"), {
 *   slot: "components",
 *   from: "./components/rest-card",
 *   name: "RestCard",
 * })
 * ```
 */
export const jsxSlot = (
  path: string,
  options: JsxSlotOptions,
): GeneratedEdit<never, never> => {
  const source =
    options.name !== undefined
      ? { from: options.from, named: [options.name] }
      : options.import;

  return new EditDescriptor(
    contributionInput["jsx-slot"]({
      path,
      slotId: options.slot,
      content:
        options.name !== undefined
          ? (options.content ?? `<${options.name} />`)
          : options.content,
      ...(source && { import: sourceImport(source) }),
    }),
  );
};

/**
 * The destination variable and named import for {@link mergeLayer}.
 */
export type MergeLayerOptions = {
  /** The variable whose initializer calls `Layer.mergeAll`. */
  readonly into: string;
  /** The module specifier as it appears in the destination file. */
  readonly from: string;
  /** The exported layer to import and pass to `Layer.mergeAll`. */
  readonly name: string;
};

/**
 * Adds a named import and appends the imported layer to a variable's
 * `Layer.mergeAll` call. Pass the path first or pipe it into `mergeLayer(options)`.
 *
 * **When to use**
 *
 * Use `mergeLayer` when the exported name is the argument. For an expression
 * such as `GitHubLabels.layer`, use `callArgument` from {@link typescript}.
 *
 * **Example**
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * const webhook = Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
 *   into: "AllRouters",
 *   from: "./webhooks/github",
 *   name: "GitHubIssueWebhook",
 * })
 * ```
 */
export const mergeLayer: {
  (path: string, options: MergeLayerOptions): GeneratedEdit<never, never>;
  (options: MergeLayerOptions): (path: string) => GeneratedEdit<never, never>;
} = Function.dual(2, (path: string, { into, from, name }: MergeLayerOptions) =>
  typescript(path, { from, named: [name] }).callArgument({
    target: into,
    call: "Layer.mergeAll",
    argument: name,
  }),
);
