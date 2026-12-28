/**
 * Declare target kinds with {@link target} and the features they support with
 * {@link module}. In {@link define}, use `yield*` to register each declaration
 * for the build. Use {@link include} to register existing definition groups
 * alongside new declarations during migration.
 */

import type {
  Contribution,
  ModuleDefinition as DomainModule,
  TargetDefinition,
} from "@repo/domain/Catalog";
import { Data, Predicate, type Effect } from "effect";
import type { BuildOptions, CatalogProgram } from "./Build";
import type * as Configuration from "./internal/configuration";
import { brand, type Opaque, type ServicesOf } from "./internal/contract";
import {
  dependency,
  referenceText,
  requirement,
  type Requirement,
} from "./internal/dependencies";
import {
  declarationSource,
  includeGroups,
  register,
  publish,
  type BuildServices,
} from "./internal/registry";
import { groupEdits } from "./internal/render";
import { local, targetRef } from "./internal/selectors";
import type { TemplateRef, EditList, Grouped, ProjectText } from "./Template";

type WithTemplates<C> = C extends unknown
  ? { readonly [K in keyof C]: string extends C[K] ? C[K] | TemplateRef : C[K] }
  : never;

/**
 * A v1 contribution that accepts a {@link TemplateRef} in place of text.
 * The build embeds the file contents in the referenced field.
 */
export type ContributionInput = WithTemplates<typeof Contribution.Encoded>;

/**
 * The v1 module record accepted by {@link defineModules}. It uses
 * `supportedOn` rules and requires explicit `dependencies` and `contributions`
 * arrays. New declarations use {@link ModuleOptions}.
 */
export type ModuleInput = Omit<typeof DomainModule.Encoded, "contributions"> & {
  readonly contributions: ReadonlyArray<ContributionInput>;
};

/**
 * The v1 target record accepted by {@link defineTargets}. It requires a
 * `contributions` array even when empty. New declarations use {@link TargetOptions}.
 */
export type TargetInput = Omit<
  typeof TargetDefinition.Encoded,
  "contributions"
> & { readonly contributions: ReadonlyArray<ContributionInput> };

/**
 * Definitions that share a source file. The build reports the file in
 * diagnostics and records it in each definition's provenance.
 */
export type DefinitionGroup<A> = {
  /** A file URL or absolute path inside the catalog root. */
  readonly source: string;
  readonly definitions: ReadonlyArray<A>;
};

/**
 * Groups of existing definitions for {@link include} or `buildCatalog`.
 * Use an empty array for either list when the catalog has no groups of that kind.
 */
export type CatalogInput = {
  readonly targets: ReadonlyArray<DefinitionGroup<TargetInput>>;
  readonly modules: ReadonlyArray<DefinitionGroup<ModuleInput>>;
};

type EnvExampleOptions = {
  readonly group: string;
  readonly comment?: string;
  readonly value?: string;
  readonly commented?: boolean;
};

const envEntry = Data.taggedEnum<{
  _tag: "env-example";
  path: string;
  name: string;
  comment: string;
  value: string;
  commented: boolean;
}>()["env-example"];

/**
 * Adds a variable to the target's `.env.example`. The scaffolder preserves
 * existing assignments, including commented ones.
 *
 * **Details**
 *
 * Pass a comment followed by an optional value, or pass an object with a
 * `group` heading and optional `comment`, `value`, and `commented` fields.
 * By default, an omitted value produces a commented, empty assignment.
 * Providing a value, even `""`, makes it active. Set `commented` to override
 * either default.
 *
 * **Example**
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * const contributions = [
 *   Catalog.envExample("LOG_LEVEL", "Override the log level"),
 *   Catalog.envExample("PORT", { group: "Server", value: "9000" }),
 * ]
 * // The file contains "# LOG_LEVEL=" and an active "PORT=9000".
 * ```
 */
export const envExample = (
  name: string,
  commentOrOptions: string | EnvExampleOptions,
  defaultValue?: string,
) => {
  const { comment, value, group, commented } = Predicate.isString(
    commentOrOptions,
  )
    ? {
        comment: commentOrOptions,
        value: defaultValue,
        group: undefined,
        commented: undefined,
      }
    : commentOrOptions;

  const entry = envEntry({
    path: "{{stack:targetPath}}/.env.example",
    name,
    comment: comment ?? "",
    value: value ?? "",
    commented: commented ?? value === undefined,
  });

  return group === undefined ? entry : { ...entry, group };
};

/**
 * Groups existing v1 module records under a source file such as `import.meta.url`.
 * Register the group with {@link include}. For new modules, yield the result
 * of {@link module} in {@link define}.
 *
 * @deprecated For new catalogs, use `module(id, options)` and yield the declaration in `define`.
 */
export const defineModules = (
  source: URL | string,
  definitions: ReadonlyArray<ModuleInput>,
): DefinitionGroup<ModuleInput> => ({
  source: String(source),
  definitions,
});

/**
 * Groups existing v1 target records under a source file such as `import.meta.url`.
 * Register the group with {@link include}. For new targets, yield the result
 * of {@link target} in {@link define}.
 *
 * @deprecated For new catalogs, use `target(options)` and yield the declaration in `define`.
 */
export const defineTargets = (
  source: URL | string,
  definitions: ReadonlyArray<TargetInput>,
): DefinitionGroup<TargetInput> => ({
  source: String(source),
  definitions,
});

declare const registry: unique symbol;

/**
 * The Effect requirement of a registration step. {@link define} supplies the
 * registry and keeps `R` as a requirement of the returned program so file
 * generators can use those services after registration.
 */
export type Registration<R> = { readonly [registry]: R };

/**
 * Registers groups from {@link defineTargets} or {@link defineModules} in
 * {@link define}. Each definition keeps its original source and template paths.
 *
 * **Details**
 *
 * Yielding the same group twice registers it once. A new declaration that
 * repeats a grouped target kind or module ID fails the build. Remove the old
 * record from the group when you migrate it.
 *
 * **Example** (Add a module to an existing target)
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 * import { Effect } from "effect"
 *
 * const apps = Catalog.defineTargets(import.meta.url, [
 *   { kind: "app", title: "App", description: "Web app", contributions: [] },
 * ])
 *
 * const declarations = Effect.gen(function* () {
 *   yield* Catalog.include({ targets: [apps], modules: [] })
 *   yield* Catalog.module("app-guide", {
 *     title: "Guide",
 *     description: "Add a guide to the app",
 *     on: ["app"],
 *     contributions: [Catalog.file(Catalog.targetPath("GUIDE.md"), "# Guide")],
 *   })
 * })
 *
 * const entry = Catalog.define("web", {}, declarations)
 * ```
 */
export const include: (
  groups: CatalogInput,
) => Effect.Effect<void, never, Registration<never>> = includeGroups;

/**
 * A local or Official target kind. In a module's `on` list the reference
 * matches every target of that kind. Use `named` to narrow the match.
 */
export type TargetRef = Opaque<"target-ref"> & {
  readonly kind: string;
  /** Selects one name. An empty string selects the default where the kind allows it. */
  named(name: string): ExactTarget;
};

/**
 * A kind and name selected by `TargetRef.named`. For example,
 * `Server.named("api")` selects the `api` server. Use `named("")` for the
 * default target. The `package` kind requires a nonempty name.
 */
export type ExactTarget = Opaque<"exact-target"> & {
  readonly kind: string;
  readonly name: string;
};

/**
 * A reference to a local module declaration or an Official module. An
 * Official reference links the catalog to Official and resolves only there.
 */
export type ModuleRef = Opaque<"module-ref"> & { readonly id: string };

/**
 * A target match in a module's `on` list. A kind string or {@link TargetRef}
 * matches any name. An {@link ExactTarget} also checks the name.
 *
 * A string resolves in the local catalog or an already linked Official catalog.
 * A local reference requires the exact declaration you registered.
 */
export type Selector = string | TargetRef | ExactTarget;

/**
 * A module ID or reference for `requiredModules` and module dependencies.
 * A string resolves locally or in an already linked Official catalog. A local
 * reference requires the exact declaration you registered.
 */
export type ModuleSelector = string | ModuleRef;

/**
 * A target reference that registers its definition when yielded in {@link define}.
 * `R` lists the services its contributions need at build time.
 */
export type TargetDeclaration<R> = TargetRef &
  Effect.Effect<void, never, Registration<R>>;

/**
 * A module reference that registers its definition when yielded in {@link define}.
 * `R` lists the services its contributions need at build time.
 */
export type ModuleDeclaration<R> = ModuleRef &
  Effect.Effect<void, never, Registration<R>>;

/**
 * An explicit `supportedRuntimes` list for Bun and Node. Omitting the field
 * leaves it out of the document and gives the same compatibility in v1.
 */
export const bunAndNode = Object.freeze(["bun", "node"] as const);

/**
 * A `supportedRuntimes` list for Bun, Node, and Deno, in that order.
 * Set it on both the target and the module to support Deno on that target.
 */
export const allRuntimes = Object.freeze([...bunAndNode, "deno"] as const);

/**
 * Options for {@link target}. The `kind` identifies the target in the catalog
 * and `title` labels it in target pickers. Runtime support defaults to Bun and Node.
 */
export type TargetOptions<L extends EditList> = Omit<
  TargetInput,
  "requiredModules" | "contributions"
> & {
  /** Modules the scaffolder adds to every target of this kind. */
  readonly requiredModules?: ReadonlyArray<ModuleSelector>;
  /** Base edits for each target, in the order the scaffolder receives them. */
  readonly contributions?: L;
};

/**
 * Options for {@link module}. The module must support at least one target.
 * Runtime support defaults to Bun and Node.
 */
export type ModuleOptions<L extends EditList> = Omit<
  ModuleInput,
  | "id"
  | "supportedOn"
  | "dependencies"
  | "contributions"
  | "configurationValue"
  | "configurationDefaults"
> & {
  /** The module can attach to any target that matches at least one selector. */
  readonly on: readonly [Selector, ...Array<Selector>];
  /** Requirements for the selected module. Omission publishes an empty list. */
  readonly dependencies?: ReadonlyArray<
    Dependency | ModuleInput["dependencies"][number]
  >;
  /** Ordered edits for the target that owns the module. */
  readonly contributions?: L;
  /** The tool choice this module offers when it supports the workspace. */
  readonly configures?: ToolChoice;
};

/**
 * Declares a target kind and the base edits for each target of that kind.
 * Yield the declaration in {@link define} to register it.
 *
 * **Details**
 *
 * Pass the declaration to a module's `on` list to support every target of
 * this kind. Call `named` to restrict the module to one name. In both cases
 * the build checks that you registered the same declaration.
 *
 * **Example** (Restrict a module to the API server)
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 * import { Effect } from "effect"
 *
 * const Server = Catalog.target({
 *   kind: "server",
 *   title: "Server",
 *   description: "HTTP server",
 *   supportedRuntimes: Catalog.allRuntimes,
 * })
 *
 * const declarations = Effect.gen(function* () {
 *   yield* Server
 *   yield* Catalog.module("api-port", {
 *     title: "API port",
 *     description: "Document the API port",
 *     on: [Server.named("api")],
 *     supportedRuntimes: Catalog.allRuntimes,
 *     contributions: [Catalog.envExample("PORT", "API port", "9000")],
 *   })
 * })
 * ```
 */
export const target = <const L extends EditList = readonly []>(
  options: TargetOptions<L>,
): TargetDeclaration<ServicesOf<L[number]>> => {
  const identity = Symbol(options.kind);

  return Object.assign(
    register<ServicesOf<L[number]>>({
      type: "target",
      identity,
      options,
      ...declarationSource(target),
    }),
    targetRef(options.kind, { [local]: identity }),
  );
};

/**
 * A reusable pair of `id` and `options`. A helper can return this pair so
 * {@link module} records the caller's file as the source of the declaration.
 */
export type ModuleDefinition<L extends EditList> = {
  readonly id: string;
  readonly options: ModuleOptions<L>;
};

/**
 * Declares a module that developers can select on any target matching `on`.
 * Yield the result in {@link define} to register the module.
 *
 * **Details**
 *
 * Both `module(id, options)` and `module({ id, options })` create a fresh
 * declaration. The build records the file that calls `module` as its source.
 * To require the module elsewhere, pass the same declaration to {@link requiresModule}.
 *
 * **Example** (Declare a module from a reusable definition)
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * const guide = {
 *   id: "app-guide",
 *   options: {
 *     title: "Guide",
 *     description: "Add a guide to each selected app",
 *     on: ["app"],
 *     contributions: [Catalog.file(Catalog.targetPath("GUIDE.md"), "# Guide")],
 *   },
 * } as const
 *
 * const Guide = Catalog.module(guide)
 * const needsGuide = Catalog.requiresModule(Guide)
 * ```
 */
export function module<const L extends EditList = readonly []>(
  definition: ModuleDefinition<L>,
): ModuleDeclaration<ServicesOf<L[number]>>;
/**
 * Declares a module by ID and options. Yield the result in {@link define}
 * and reuse it wherever another declaration refers to this module.
 */
export function module<const L extends EditList = readonly []>(
  id: string,
  options: ModuleOptions<L>,
): ModuleDeclaration<ServicesOf<L[number]>>;
export function module<const L extends EditList>(
  ...args:
    | [definition: ModuleDefinition<L>]
    | [id: string, options: ModuleOptions<L>]
): ModuleDeclaration<ServicesOf<L[number]>> {
  const { id, options } =
    args.length === 1 ? args[0] : { id: args[0], options: args[1] };

  const identity = Symbol(id);

  return Object.assign(
    register<ServicesOf<L[number]>>({
      type: "module",
      id,
      identity,
      options,
      ...declarationSource(module),
    }),
    {
      [brand]: "module-ref" as const,
      [local]: identity,
      id,
    },
  );
}

/**
 * A requirement from {@link requiresModule} or {@link requiresTarget}.
 * List it in the requesting module's `dependencies` so the scaffolder can
 * resolve it when a developer selects the module.
 */
export type Dependency = Opaque<"dependency"> & {
  readonly [requirement]: Requirement;
};

/**
 * A dependency with a role that identifies one target. The scaffolder
 * resolves `packageName` to that target's package in file text and manifest
 * dependency names.
 *
 * **Gotchas**
 *
 * A module that uses `packageName` must list the same dependency object in
 * `dependencies`. Listing only a different object with the same role fails
 * the build. Use lowercase letters, digits, and hyphens in the module ID
 * and role. A role must start with a letter or digit.
 */
export type NamedDependency = Dependency & {
  readonly packageName: ProjectText;
};

/**
 * A role that follows one or more incoming module connections. Each connected
 * target supplies its own package name inside {@link forEach}.
 */
export type ManyDependency = Dependency & {
  readonly cardinality: "many";
  readonly [requirement]: Requirement & { role: string; reference: string };
};

/**
 * Tokens for the current target in a {@link forEach} group. The scaffolder
 * resolves both fields separately for each connection.
 */
export type Connection = {
  /** A name for paths or code. For example, `shop-web` becomes `ShopWeb`. */
  readonly identifier: ProjectText;
  /** The connected target's package name, suitable for a workspace dependency. */
  readonly packageName: ProjectText;
};

/**
 * Requires another module on the requesting target by default. Set `on` to
 * require the module on a specific target instead. The scaffolder also
 * includes that target.
 *
 * **Details**
 *
 * With `on` and `role`, a recipe can select a different target of the same
 * kind. The returned {@link NamedDependency} exposes the selected target's
 * package name. Use {@link requiresTarget} when no particular module is required.
 *
 * **Example** (Use the selected server's package)
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * const Server = Catalog.target({
 *   kind: "server",
 *   title: "Server",
 *   description: "API server",
 * })
 * const backend = Catalog.requiresModule("server-api", {
 *   on: Server.named("api"),
 *   role: "backend",
 * })
 *
 * const Reader = Catalog.module("reader", {
 *   title: "Reader",
 *   description: "Read from the API",
 *   on: ["app"],
 *   dependencies: [backend],
 *   contributions: [Catalog.packageJson().workspace(backend.packageName)],
 * })
 * ```
 */
export function requiresModule(
  module: ModuleSelector,
  options: { readonly on: ExactTarget; readonly role: string },
): NamedDependency;

/**
 * Requires a module on the same target by default. Set `on` to select a
 * specific target by kind and name.
 */
export function requiresModule(
  module: ModuleSelector,
  options?: { readonly on: ExactTarget; readonly role?: never },
): Dependency;

export function requiresModule(
  module: ModuleSelector,
  options?: { readonly on: ExactTarget; readonly role?: string },
): Dependency | NamedDependency {
  return dependency({ module, ...options });
}

/**
 * Requires a target without selecting a particular module on it. A `role`
 * names the dependency within the requesting module and lets a recipe select
 * another target of the same kind.
 *
 * **Details**
 *
 * Set `fromModule` to follow an incoming dependency. The named module must
 * support the specified target kind and require the module declaring this
 * role. By default, the scaffolder requires exactly one matching connection.
 * An explicit role binding must agree with that connection.
 *
 * With `cardinality: "many"`, at least one target must match. The scaffolder
 * uses all matches and rejects explicit bindings for the role. See
 * {@link forEach} for an example.
 *
 * **Example** (Read the package name of a shared library)
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * const Library = Catalog.target({
 *   kind: "package",
 *   title: "Library",
 *   description: "Shared code",
 * })
 * const shared = Catalog.requiresTarget(Library.named("domain"), {
 *   role: "contracts",
 * })
 *
 * const dependencies = [shared]
 * const contributions = [Catalog.packageJson().workspace(shared.packageName)]
 * ```
 */
export function requiresTarget(
  target: ExactTarget,
  options: {
    readonly role: string;
    readonly fromModule: ModuleSelector;
    readonly cardinality: "many";
  },
): ManyDependency;

/**
 * Names a target dependency and exposes its package name. With `fromModule`,
 * exactly one target of this kind must connect through the specified module.
 */
export function requiresTarget(
  target: ExactTarget,
  options: {
    readonly role: string;
    readonly fromModule?: ModuleSelector;
    readonly cardinality?: never;
  },
): NamedDependency;

/**
 * Requires a specific target by kind and name. Add a `role` to expose its
 * package name to the requesting module's contributions.
 */
export function requiresTarget(target: ExactTarget): Dependency;

export function requiresTarget(
  target: ExactTarget,
  options?: { role: string; fromModule?: ModuleSelector; cardinality?: "many" },
): Dependency | NamedDependency | ManyDependency {
  return dependency({ target, ...options });
}

/**
 * Describes edits to repeat for every target connected through a
 * {@link ManyDependency}. The callback runs once when you call `forEach`.
 * The scaffolder resolves the {@link Connection} tokens for each target.
 *
 * **Gotchas**
 *
 * List the same role object in the module's `dependencies`. Use the
 * connection's tokens only in that role's edits. The build rejects nested
 * repetitions, so put separate groups side by side.
 *
 * **Example** (Write one file on the server for each connected app)
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * const App = Catalog.target({ kind: "app", title: "App", description: "Web app" })
 * const Server = Catalog.target({
 *   kind: "server",
 *   title: "Server",
 *   description: "API server",
 * })
 * const Reader = Catalog.module("reader", {
 *   title: "Reader",
 *   description: "Connect this app to the API",
 *   on: [App],
 *   dependencies: [
 *     Catalog.requiresModule("server-api", { on: Server.named("api") }),
 *   ],
 * })
 * const clients = Catalog.requiresTarget(App.named(""), {
 *   role: "clients",
 *   fromModule: Reader,
 *   cardinality: "many",
 * })
 *
 * const Api = Catalog.module("server-api", {
 *   title: "API",
 *   description: "List the apps that use this API",
 *   on: [Server],
 *   dependencies: [clients],
 *   contributions: Catalog.forEach(clients, (client) => [
 *     Catalog.file(
 *       Catalog.targetPath(`clients/${client.identifier.toString()}.txt`),
 *       client.packageName,
 *     ),
 *   ]),
 * })
 * ```
 */
export function forEach<const L extends EditList>(
  role: ManyDependency,
  describe: (connection: Connection) => L,
): Grouped<L>;
export function forEach(
  role: ManyDependency,
  describe: (connection: Connection) => EditList,
): EditList {
  const { reference } = role[requirement];

  return groupEdits(
    role,
    describe({
      identifier: referenceText("Identifier", reference),
      packageName: referenceText("ConnectionPackage", reference),
    }),
  );
}

/**
 * A workspace tool option for `ModuleOptions.configures`. The build adds
 * `setting` to the module's categories. The project can select the module
 * by its `value`.
 *
 * **Details**
 *
 * The `typescript` setting accepts `"6"` or `"7"`. The `lint`, `format`, `test`,
 * and `monorepo` settings accept nonempty strings. A module can configure
 * only one setting.
 *
 * `defaultFor` lists supported runtimes that use this value when the project
 * omits the setting. Two defaults for the same setting and runtime fail
 * the build. An explicit project choice takes precedence.
 *
 * **Example**
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * const Oxlint = Catalog.module("lint-with-oxlint", {
 *   title: "Oxlint",
 *   description: "Lint the workspace with Oxlint",
 *   on: ["workspace"],
 *   configures: { setting: "lint", value: "oxlint", defaultFor: ["bun"] },
 *   contributions: [Catalog.file(".oxlintrc.json", "{}")],
 * })
 * ```
 */
export type ToolChoice = typeof Configuration.ToolChoice.Type;

/**
 * Returns an Effect that builds a v1 catalog from registered targets and
 * modules. Each run starts with an empty registry and returns the validated
 * document, its JSON, and separate source provenance.
 *
 * **Details**
 *
 * Yield each local declaration in `declarations`, including any referenced
 * by other declarations. Repeated yields of the same object register it once.
 * Distinct declarations with the same target kind or module ID fail the build
 * before it loads Official or runs file generators.
 *
 * By default the build sorts targets by kind and modules by ID. Use
 * `order: "declaration"` to keep the first registration order in each list.
 * Both modes preserve the order of contributions within each definition.
 *
 * For a CLI entry, export the program as the default and provide `BuildRoot`
 * relative to the entry file. The root must contain the declarations and
 * templates. Provide services for file generators on the returned program.
 *
 * **Example** (Build a catalog with one target and one optional module)
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 * import { Effect } from "effect"
 *
 * const App = Catalog.target({
 *   kind: "app",
 *   title: "App",
 *   description: "Console application",
 * })
 * const Greeting = Catalog.module("app-greeting", {
 *   title: "Greeting",
 *   description: "Print a greeting",
 *   on: [App],
 *   contributions: [
 *     Catalog.file(Catalog.targetPath("hello.ts"), 'console.log("Hello")'),
 *   ],
 * })
 *
 * export default Catalog.define(
 *   "greetings",
 *   {},
 *   Effect.gen(function* () {
 *     yield* App
 *     yield* Greeting
 *   }),
 * ).pipe(Effect.provide(Catalog.BuildRoot.layer(".")))
 * ```
 */
export function define<A, E, R, OE = never, OR = never>(
  id: string,
  options: BuildOptions<OE, OR>,
  declarations: Effect.Effect<A, E, R>,
): CatalogProgram<E | OE, BuildServices<R> | OR>;
export function define<A, E, R, OE, OR>(
  id: string,
  options: BuildOptions<OE, OR>,
  declarations: Effect.Effect<A, E, R>,
) {
  // Registration<R> carries the requirements of deferred edits. Rendering them
  // in this same effect transfers those requirements to the caller.
  return publish(id, options, declarations);
}
