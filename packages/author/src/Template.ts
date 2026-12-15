/**
 * Describe files and edits to publish. A catalog build embeds source text
 * and prepares runtime variants. The scaffolder renders project tokens when
 * it applies the resulting contributions.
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
import { brand, type Opaque, type ServicesOf } from "./internal/contract";
import {
  EditDescriptor,
  groupEdits,
  readSource,
  type ManifestField,
  type RuntimeBodies,
} from "./internal/render";

/** A generated-file body kept in an ordinary file and embedded at build time. */
export type TemplateRef = {
  readonly _tag: "TemplateRef";
  readonly url: string;
  readonly relativeTo?: "root";
};

/** Recognize a template reference before resolving its URL. */
export { isTemplateRef } from "./internal/contract";

/**
 * Embed a UTF-8 file from the catalog root in a contribution field.
 * Use this for fields such as `previousContents` or the body of a Markdown section.
 */
export const template = (source: string): TemplateRef => ({
  _tag: "TemplateRef",
  url: source,
  relativeTo: "root",
});

/**
 * Resolve template paths against `base` with URL semantics, so a directory
 * base needs a trailing slash: `templates(new URL("../templates/", import.meta.url))`.
 * Nothing is read until `buildCatalog` runs.
 * @deprecated For new catalogs, use `copy` for files or `readText` in a file generator.
 */
export const templates =
  (base: URL | string) =>
  (path: string): TemplateRef => ({
    _tag: "TemplateRef",
    url: new URL(path, base).href,
  });

/** Project runtimes supported by the v1 scaffolder. */
export type RuntimeName = "bun" | "node" | "deno";

/** Text that resolves against a project when the scaffolder consumes the document. */
export type ProjectText = Opaque<"project-text"> & { toString(): string };

/** Literal text or a token resolved in the user’s project. */
export type Text = string | ProjectText;

/**
 * Choose inline text when a developer scaffolds a project. Give each runtime a
 * value or use `null` to omit its text. The catalog keeps the branches in the
 * order you declare them. Use {@link when} to guard a whole edit.
 *
 * **Example**
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * const driver = Catalog.byRuntime({
 *   bun: "@effect/sql-sqlite-bun",
 *   node: "@effect/sql-sqlite-node",
 *   deno: "@effect/sql-sqlite-node",
 * })
 * const dependency = Catalog.packageJson().dependency(driver, "^4.2.0")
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

/** A contribution with the errors and publisher services of its content Effect. */
export type GeneratedEdit<E, R> = EditDescriptor<E, R>;

/** A typed v1 contribution or an edit described with an authoring helper. */
export type Edit<E = never, R = never> =
  | ContributionInput
  | GeneratedEdit<E, R>;

/** Ordered edits accepted by a target, module, or contribution group. */
export type EditList = ReadonlyArray<Edit<unknown, unknown>>;

type ErrorOf<T> = T extends GeneratedEdit<infer E, unknown> ? E : never;

/** A group of edits preserving the errors and services required by its members. */
export type Grouped<L extends EditList> = ReadonlyArray<
  Edit<ErrorOf<L[number]>, ServicesOf<L[number]>>
>;

/** File content prepared for selection by the scaffolder at project creation. */
export type RuntimeFileBody = Opaque<"runtime-file-body"> & RuntimeBodies;

/** Rendering failures paired with the runtime of each failed variant. */
export type RuntimeVariantErrors<E> = {
  readonly _tag: "RuntimeVariantErrors";
  readonly failures: ReadonlyArray<{
    readonly runtime: RuntimeName;
    readonly cause: E;
  }>;
};

/** The absolute publisher root and helpers for rendering supported runtime variants. */
export type FileContext = {
  readonly root: string;
  readonly config: {
    byRuntime(
      render: (runtime: RuntimeName) => string,
    ): Effect.Effect<RuntimeFileBody>;
    byRuntime<E, R>(
      render: (runtime: RuntimeName) => Effect.Effect<string, E, R>,
    ): Effect.Effect<
      RuntimeFileBody,
      [E] extends [never] ? never : RuntimeVariantErrors<E>,
      R
    >;
  };
};

/** File text, a content Effect, or a generator using the file’s build context. */
export type Contents<E, R> =
  | Text
  | Effect.Effect<Text | RuntimeFileBody, E, R>
  | ((ctx: FileContext) => Effect.Effect<Text | RuntimeFileBody, E, R>);

/** Materialize text or run the publisher’s Effect after registration succeeds. */
export const file = <E = never, R = never>(
  destination: string,
  contents: Contents<E, R>,
): NoInfer<GeneratedEdit<E, R>> =>
  new EditDescriptor({ destination, contents });

/** How to handle an existing destination. The same policy applies to every file in a group. */
export type CopyOptions = {
  readonly createOnly?: boolean;
  readonly existingOnly?: boolean;
  readonly conflictOnModify?: boolean;
  readonly previousContents?: string | TemplateRef;
};

const copiedFile = (
  source: string,
  destination: string,
  options: CopyOptions,
): ContributionInput => ({
  _tag: "file",
  path: destination,
  contents: template(source),
  ...Struct.pick(options, [
    "createOnly",
    "existingOnly",
    "conflictOnModify",
    "previousContents",
  ]),
});

/** Copy a catalog file. Use `previousContents` with {@link template} to replace an earlier version while protecting user edits. */
export const copy = (
  source: string,
  destination: Text,
  options: CopyOptions = {},
): GeneratedEdit<never, never> =>
  new EditDescriptor(copiedFile(source, String(destination), options));

/** Make a destination relative to the selected target in the generated workspace. */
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
 * Copy every UTF-8 file under a template directory to the same path in the target.
 *
 * **Details**
 *
 * At build time, files including dotfiles are sorted by their full relative paths
 * using `/` separators. Empty trees, symlinks and special files fail the build.
 * Use {@link copyFiles} to select files or control their order.
 *
 * **Example**
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * const contributions = [Catalog.copyAll("templates/package-ai-core")]
 * ```
 */
export const copyAll = (
  directory: string,
  options: CopyOptions = {},
): GeneratedEdit<never, never> => mirror(directory, options);

/**
 * Copy selected paths from a template directory into the target in the given order.
 * Spread the edits into a contribution list. Use {@link copy} for renamed files.
 *
 * **Example**
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * const contributions = [
 *   ...Catalog.copyFiles("templates/catalog", ["README.md", "scripts/build.ts"]),
 * ]
 * ```
 */
export const copyFiles = (
  directory: string,
  files: ReadonlyArray<string>,
  options: CopyOptions = {},
): ReadonlyArray<GeneratedEdit<never, never>> =>
  files.map((relative) => mirror(directory, options, relative));

/** Read a UTF-8 file relative to the catalog root using the provided filesystem. */
export const readText = (
  source: string,
): Effect.Effect<
  string,
  PlatformError.PlatformError,
  BuildRoot | FileSystem.FileSystem | Path.Path
> => readSource(source);

/** A predicate on the project choices the scaffolder will receive. */
export type Condition = Opaque<"condition"> & { readonly [clause]: Clause };

/** A scaffold-time value that can be compared with a known project choice. */
export type Setting<T extends string> = ProjectText & {
  is(value: T): Condition;
};

/** Project settings available to conditions and generated text. */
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
 * Apply a condition to a group of contributions when a developer scaffolds a project.
 * Pass the edits directly or pipe them into `when(condition)`. See how
 * [Greeting adds a Bun file and script together](/author/publish#generate-the-runtime-file).
 */
export function when<const L extends EditList>(
  condition: Condition,
  edits: L,
): Grouped<L>;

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

/** Operations that add entries to one destination package.json. */
export type PackageEdits = {
  export(name: string, value: Text): GeneratedEdit<never, never>;
  script(name: Text, command: Text): GeneratedEdit<never, never>;
  dependency(name: Text, version: Text): GeneratedEdit<never, never>;
  /** Add a local package to dependencies using the project's package manager. */
  workspace(name: Text): GeneratedEdit<never, never>;
  devDependency(name: Text, version: Text): GeneratedEdit<never, never>;
};

/**
 * Edit the selected target's package.json. Pass a workspace-relative path to edit
 * another manifest, such as `"package.json"` for the workspace root.
 *
 * **Example**
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * const pkg = Catalog.packageJson()
 * const contributions = [pkg.workspace("@repo/domain"), pkg.script("build", "tsc")]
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

/** The selected target's package name, resolved when the consumer scaffolds the project. */
export const packageName: ProjectText = {
  [brand]: "project-text",
  toString: () => "{{stack:packageName}}",
};

/** The local package version for the consumer’s package manager. */
export const workspaceDependency: ProjectText = {
  [brand]: "project-text",
  toString: () => "{{stack:workspaceDependency}}",
};

/** Import a default binding, named exports or a namespace for a TypeScript or JSX edit. */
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

/** Edits to a call in a variable's initializer. Each method contributes one edit. */
export type TypeScriptEdits = {
  /** Add an argument, optionally after an anchor or subject to a sibling call check. */
  callArgument(options: {
    readonly target: string;
    readonly call: string;
    readonly argument: string | TemplateRef;
    readonly requiredCall?: NonNullable<
      Extract<ContributionInput, { _tag: "ts-call-arg" }>["requiredCall"]
    >;
    readonly afterArgument?: string;
    readonly allowFollowingArguments?: true;
  }): GeneratedEdit<never, never>;
  /** Add a property to the object passed to the call. */
  objectField(options: {
    readonly target: string;
    readonly call: string;
    readonly field: string;
    readonly value: string | TemplateRef;
  }): GeneratedEdit<never, never>;
};

/**
 * Share a destination and import across TypeScript edits. Omit the import when
 * adding fields that only use bindings already in the file.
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
 * const contributions = [
 *   main.objectField({ target: "Model", call: "S.Struct", field: "rest", value: "Rest.Model" }),
 *   main.callArgument({ target: "Message", call: "S.Union", argument: "Rest.GotMessage" }),
 * ]
 * ```
 */
export function typescript(path: string, source: SourceImport): TypeScriptEdits;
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
    new EditDescriptor({
      _tag: "ts-object-field",
      path,
      targetVariable: target,
      functionName: call,
      field,
      value,
      ...(source && { import: sourceImport(source) }),
    });

  if (source === undefined) return { objectField };

  return {
    objectField,
    callArgument: (options) =>
      new EditDescriptor({
        _tag: "ts-call-arg",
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
  };
}

/** A named component with optional custom markup, or explicit JSX with an optional import. */
export type JsxSlotOptions = {
  readonly slot: string;
} & (
  | {
      readonly from: string;
      readonly name: string;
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
 * Insert JSX at an `@slot` marker. Supply a named component to insert `<Name />`
 * or pass `content` for markup with props or children.
 *
 * **Example**
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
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

  return new EditDescriptor({
    _tag: "jsx-slot",
    path,
    slotId: options.slot,
    content:
      options.name !== undefined
        ? (options.content ?? `<${options.name} />`)
        : options.content,
    ...(source && { import: sourceImport(source) }),
  });
};

/** Identify the layer collection to update and the import to add. */
export type MergeLayerOptions = {
  readonly into: string;
  readonly from: string;
  readonly name: string;
};

/** Add a layer import and register it in the selected destination. */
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
