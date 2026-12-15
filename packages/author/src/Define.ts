/**
 * Declare targets, modules, and dependencies. In `define`, use `yield*` to
 * publish each declaration. Use `include` to keep existing definition groups
 * while you migrate a catalog.
 */

import type {
  Contribution,
  ModuleDefinition as DomainModule,
  TargetDefinition,
} from "@repo/domain/Catalog";
import { Predicate, type Effect } from "effect";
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

/** A Contribution whose free-text fields may point at a template file. */
export type ContributionInput = WithTemplates<typeof Contribution.Encoded>;

/** A module definition in its JSON shape, with template-backed contributions. */
export type ModuleInput = Omit<typeof DomainModule.Encoded, "contributions"> & {
  readonly contributions: ReadonlyArray<ContributionInput>;
};

/** A target definition in its JSON shape, with template-backed contributions. */
export type TargetInput = Omit<
  typeof TargetDefinition.Encoded,
  "contributions"
> & { readonly contributions: ReadonlyArray<ContributionInput> };

/** Definitions declared in one source file, which errors and provenance name. */
export type DefinitionGroup<A> = {
  readonly source: string;
  readonly definitions: ReadonlyArray<A>;
};

/** Target and module groups to publish together. */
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

/**
 * Document a local configuration key. Pass a comment and an optional default value,
 * or use an options object with a required `group` string. The `comment` and `value`
 * strings and the `commented` boolean are optional. For example,
 * `envExample("PORT", { group: "Server", value: "9000", commented: true })`
 * shows the suggested port as a comment.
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

  const entry = {
    _tag: "env-example" as const,
    path: "{{stack:targetPath}}/.env.example",
    name,
    comment: comment ?? "",
    value: value ?? "",
    commented: commented ?? value === undefined,
  };

  return group === undefined ? entry : { ...entry, group };
};

/**
 * Group modules under their source file.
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
 * Group targets under their source file.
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

/** Services needed later to materialize the declarations yielded by a feature. */
export type Registration<R> = { readonly [registry]: R };

/** Register released definition groups with their original source locations. */
export const include: (
  groups: CatalogInput,
) => Effect.Effect<void, never, Registration<never>> = includeGroups;

/** A target kind. Call named to select one target of that kind. */
export type TargetRef = Opaque<"target-ref"> & {
  readonly kind: string;
  named(name: string): ExactTarget;
};

/** A selector for a target of one kind with one specific name. */
export type ExactTarget = Opaque<"exact-target"> & {
  readonly kind: string;
  readonly name: string;
};

/** A reference to a module by stable ID. */
export type ModuleRef = Opaque<"module-ref"> & { readonly id: string };

/** A local kind, linked target reference, or exact named target. */
export type Selector = string | TargetRef | ExactTarget;

/** A declaration reference or an ID resolved in the linked catalogs. */
export type ModuleSelector = string | ModuleRef;

/** A target selector that registers its definition when yielded. */
export type TargetDeclaration<R> = TargetRef &
  Effect.Effect<void, never, Registration<R>>;

/** A module reference that registers its definition when yielded. */
export type ModuleDeclaration<R> = ModuleRef &
  Effect.Effect<void, never, Registration<R>>;

/** Explicit support for Bun and Node. Use this when a feature excludes Deno. */
export const bunAndNode = Object.freeze(["bun", "node"] as const);

/** All three v1 runtimes, in publication order. New runtimes require an explicit opt-in. */
export const allRuntimes = Object.freeze([...bunAndNode, "deno"] as const);

/** Metadata, requirements, and ordered edits for a target kind. */
export type TargetOptions<L extends EditList> = Omit<
  TargetInput,
  "requiredModules" | "contributions"
> & {
  readonly requiredModules?: ReadonlyArray<ModuleSelector>;
  readonly contributions?: L;
};

/** The targets that can select a module and the contributions it publishes. */
export type ModuleOptions<L extends EditList> = Omit<
  ModuleInput,
  | "id"
  | "supportedOn"
  | "dependencies"
  | "contributions"
  | "configurationValue"
  | "configurationDefaults"
> & {
  readonly on: readonly [Selector, ...Array<Selector>];
  readonly dependencies?: ReadonlyArray<
    Dependency | ModuleInput["dependencies"][number]
  >;
  readonly contributions?: L;
  readonly configures?: ToolChoice;
};

/** Yield the returned declaration to publish it. Use it directly as a target selector. */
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

/** A reusable module ID and its options. Pass the pair to {@link module} where you register it. */
export type ModuleDefinition<L extends EditList> = {
  readonly id: string;
  readonly options: ModuleOptions<L>;
};

/**
 * Declare a module by ID and options, or pass a reusable definition with both fields.
 * The call site supplies the source location. Yield the declaration to publish it.
 */
export function module<const L extends EditList = readonly []>(
  definition: ModuleDefinition<L>,
): ModuleDeclaration<ServicesOf<L[number]>>;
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

/** A module or target requirement to list in the owning declaration. */
export type Dependency = Opaque<"dependency"> & {
  readonly [requirement]: Requirement;
};

/** A role whose package name follows the selected target binding. */
export type NamedDependency = Dependency & {
  readonly packageName: ProjectText;
};

/** A role that can bind several targets and be traversed with {@link forEach}. */
export type ManyDependency = Dependency & {
  readonly cardinality: "many";
  readonly [requirement]: Requirement & { role: string; reference: string };
};

/** Scaffold-time identifier and package name for the current binding. */
export type Connection = {
  readonly identifier: ProjectText;
  readonly packageName: ProjectText;
};

/** Require a module on the same target, or select an exact target with on. */
export function requiresModule(
  module: ModuleSelector,
  options: { readonly on: ExactTarget; readonly role: string },
): NamedDependency;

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

/** Require an exact target, optionally exposing its binding through a role. */
export function requiresTarget(
  target: ExactTarget,
  options: {
    readonly role: string;
    readonly fromModule: ModuleSelector;
    readonly cardinality: "many";
  },
): ManyDependency;

export function requiresTarget(
  target: ExactTarget,
  options: {
    readonly role: string;
    readonly fromModule?: ModuleSelector;
    readonly cardinality?: never;
  },
): NamedDependency;

export function requiresTarget(target: ExactTarget): Dependency;

export function requiresTarget(
  target: ExactTarget,
  options?: { role: string; fromModule?: ModuleSelector; cardinality?: "many" },
): Dependency | NamedDependency | ManyDependency {
  return dependency({ target, ...options });
}

/** Describe one group of edits that the planner repeats for each bound connection. */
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

/** A project tool setting, the value offered, and the runtimes that should default to it. */
export type ToolChoice = typeof Configuration.ToolChoice.Type;

/** Run registration afresh on each build, then publish a validated v1 document. */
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
