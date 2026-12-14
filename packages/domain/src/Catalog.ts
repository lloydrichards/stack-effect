import {
  Array as Arr,
  Effect,
  Equal,
  type Graph,
  Option,
  Result,
  Schema,
  SchemaGetter,
  String as Str,
} from "effect";
import { Url } from "effect/http";
import { RepositoryPath } from "./RepositoryPath";

export class CatalogNotFound extends Schema.TaggedError<
  CatalogNotFound,
  { readonly brand: unique symbol }
>()("CatalogNotFound", {
  catalog: Schema.Literals(["target", "module"]),
  entity: Schema.Literals(["target-kind", "module"]),
  id: Schema.String,
}) {
  override get message(): string {
    return `Catalog ${this.entity} "${this.id}" was not found.`;
  }
}

/**
 * The values that occur more than once, each listed once in first-seen order.
 *
 * **When to use**
 *
 * Report repeated identities from a schema check. Values compare with `Equal`,
 * so a structured identity needs no string key.
 */
export const duplicates = <A>(values: ReadonlyArray<A>): Array<A> =>
  Arr.dedupe(
    values.filter(
      (value, index) => values.findIndex(Equal.equals(value)) !== index,
    ),
  );

export const ModuleId = Schema.String.pipe(Schema.brand("ModuleId"));

export type ModuleId = typeof ModuleId.Type;

export const ModuleCapability = Schema.String.pipe(
  Schema.brand("ModuleCapability"),
);

export type ModuleCapability = typeof ModuleCapability.Type;

const isSafeTargetSegment = (segment: string): boolean => {
  const trimmed = segment.trim();
  const normalized = Str.kebabCase(trimmed);

  return (
    trimmed.length > 0 &&
    !trimmed.startsWith(".") &&
    !/[\\:\0]/.test(trimmed) &&
    normalized.length > 0 &&
    normalized !== "node-modules" &&
    !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(normalized)
  );
};

export const TargetName = Schema.String.check(
  Schema.makeFilter(
    (name) =>
      name.trim() === "" ||
      // A leading dash would parse as a flag where a name becomes a CLI argument.
      (!name.trim().startsWith("-") &&
        name.split("/").every(isSafeTargetSegment)) ||
      "Target names must contain safe, non-empty directory segments",
  ),
);

export const TargetKind = Schema.String.check(
  Schema.makeFilter(
    (kind) =>
      (!kind.includes("/") &&
        isSafeTargetSegment(kind) &&
        kind === Str.kebabCase(kind)) ||
      "Target kinds must be canonical safe directory segments",
  ),
).pipe(Schema.brand("TargetKind"));

export type TargetKind = typeof TargetKind.Type;

/** Whether targets of this kind use the workspace package directory and scope. */
export const isPackageTargetKind = (kind: string): boolean =>
  kind === "package" ||
  kind === "package-ai" ||
  kind === "package-db" ||
  kind === "package-library";

/** Directory ownership overlaps only at complete segment boundaries. */
export const targetPathsOverlap = (left: string, right: string): boolean => {
  const a = left.toLowerCase();
  const b = right.toLowerCase();

  return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
};

export const TargetKey = Schema.String.pipe(Schema.brand("TargetKey"));

export type TargetKey = typeof TargetKey.Type;

export class TargetIdentity extends Schema.Class<
  TargetIdentity,
  { readonly brand: unique symbol }
>("TargetIdentity")(
  Schema.Struct({
    kind: TargetKind,
    name: TargetName,
  }).check(
    Schema.makeFilter(
      (identity) =>
        identity.kind !== "package" ||
        identity.name.trim().length > 0 ||
        "Package targets require a non-empty name",
    ),
  ),
) {
  hasExplicitName(): boolean {
    return this.name.trim().length > 0;
  }

  toPath(defaultName?: string, placement?: TargetPlacement): RepositoryPath {
    const segments = targetNameSegments(this.name);

    if (this.kind === "workspace") return RepositoryPath.make(".");

    if (placement) {
      const folder = segments.join("/") || placement.defaultDirectory;

      return RepositoryPath.make(`${placement.root}/${folder}`);
    }

    // Without a name or default, a package lives under its kind, as apps do.
    if (isPackageTargetKind(this.kind))
      return RepositoryPath.make(
        `packages/${this.canonicalName(defaultName) || this.kind}`,
      );

    if (segments.length > 0)
      return RepositoryPath.make(`apps/${segments.join("/")}`);

    const defaults = targetNameSegments(defaultName ?? "");

    const prefix =
      this.kind === "client-react" || this.kind === "client-foldkit"
        ? "client"
        : this.kind;

    const leaf = defaults.at(-1);

    return RepositoryPath.make(
      [
        "apps",
        ...defaults.slice(0, -1),
        leaf ? `${prefix}-${leaf}` : prefix,
      ].join("/"),
    );
  }

  toKey(): TargetKey {
    return TargetKey.make(
      this.kind === "workspace" ? "." : `${this.kind}/${this.canonicalName()}`,
    );
  }

  matchesReference(reference: TargetIdentity, defaultName?: string): boolean {
    return (
      this.kind === reference.kind &&
      (this.kind === "workspace" ||
        this.canonicalName(defaultName) ===
          reference.canonicalName(defaultName))
    );
  }

  withDefaultName(defaultName?: string): TargetIdentity {
    return new TargetIdentity({
      kind: this.kind,
      name: this.canonicalName(defaultName),
    });
  }

  private canonicalName(defaultName?: string): string {
    const name = this.name.trim() === "" ? (defaultName ?? "") : this.name;

    return targetNameSegments(name).join("/");
  }

  /**
   * Returns the package.json "name" field value for this target.
   * - Packages use scoped names: `@repo/<name>`
   * - Apps use flat names: `<kind>` or `<kind>-<name>`
   * Hierarchical name segments are joined with hyphens for npm names.
   */
  toPackageName(): string {
    const slug = targetNameSlug(this);
    const resolvedName = slug || this.kind;

    if (isPackageTargetKind(this.kind)) return `@repo/${resolvedName}`;

    switch (this.kind) {
      case "workspace":
        return resolvedName;
      default:
        return slug ? `${this.kind}-${slug}` : this.kind;
    }
  }

  matches(supportedOn: SupportedOn, defaultName?: string): boolean {
    return SupportedOn.match(supportedOn, {
      identity: (s) => this.matchesReference(s.identity, defaultName),
      kind: (s) => s.kind === this.kind,
    });
  }
}

const targetNameSegments = (name: string): Array<string> =>
  name.trim() === ""
    ? []
    : name.split("/").map((segment) => Str.kebabCase(segment.trim()));

const targetNameSlug = (identity: TargetIdentity): string =>
  targetNameSegments(identity.name).join("-");

const SupportedOn = Schema.TaggedUnion({
  kind: {
    kind: TargetKind,
  },
  identity: {
    identity: TargetIdentity,
  },
});

export type SupportedOn = typeof SupportedOn.Type;

/**
 * Makes a key optional in a published document and fills `value` when it is
 * absent, so the decoded type is total.
 *
 * **Gotchas**
 *
 * Encoding drops a value equal to the default, so a document decoded and
 * encoded again keeps the bytes an author wrote without the default.
 */
const withOmittedDefault = <A>(schema: Schema.Codec<A>, value: A) =>
  Schema.optionalKey(schema).pipe(
    Schema.decodeTo(Schema.toType(schema), {
      decode: SchemaGetter.withDefault(Effect.succeed(value)),
      encode: SchemaGetter.transformOptional(
        Option.filter((encoded: A) => !Equal.equals(encoded, value)),
      ),
    }),
  );

const ScriptPhase = Schema.Literals(["finalize", "post-finalize"]);

const ScriptDefinition = Schema.Struct({
  label: Schema.String,
  command: Schema.String,
  // The default holds a template token, so a decoding default would make
  // capability checks see `token:targetPath` the author never wrote.
  workdir: Schema.String.pipe(
    Schema.optionalKey,
    Schema.withConstructorDefault(Effect.succeed("{{stack:targetPath}}")),
  ),
  phase: withOmittedDefault(ScriptPhase, "finalize"),
});

const ModuleImplication = Schema.Struct({
  targetKind: TargetKind,
  moduleId: ModuleId,
});

export type ModuleImplication = typeof ModuleImplication.Type;

/** Names a target relationship within a single module. */
export const DependencyRole = Schema.String.check(
  Schema.isPattern(/^[a-z0-9][a-z0-9-]*$/),
);

/**
 * Repeats a module contribution once per target connected through this role.
 * The role must name a `required-target` dependency with `cardinality: "many"`.
 */
const forEach = Schema.optionalKey(DependencyRole);

/** Named config and target-context fields usable as whole-edit guards. */
export const ContributionCondition = Schema.Literals([
  "telemetryEnabled",
  "noTelemetry",
  "telemetryTraces",
  "noTelemetryTraces",
  "telemetryLogsOrMetrics",
  "telemetryMetrics",
  "telemetryLogs",
  "hasApps",
  "runtime",
  "packageManager",
  "typescript",
  "lint",
  "format",
  "test",
  "monorepo",
  "noMonorepo",
  "effectOxlint",
  "standaloneOxlint",
  "standaloneEffectOxlint",
  "typescript7Diagnostics",
]);

/** A bare condition that can guard an entire contribution. */
export type ContributionCondition = typeof ContributionCondition.Type;

const when = Schema.optionalKey(ContributionCondition);

/** Recognized arguments to a sibling initializer on which a composition depends. */
export const RequiredCall = Schema.Struct({
  targetVariable: Schema.NonEmptyString,
  functionName: Schema.NonEmptyString,
  argumentLists: Schema.NonEmptyArray(Schema.Array(Schema.NonEmptyString)),
  /** If the call uses one of these names, it must bind the named export at that path. */
  namedImports: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
});

export type RequiredCall = typeof RequiredCall.Type;

/** A Markdown page title and one section whose first heading identifies it in the guide. */
export const MarkdownSection = Schema.Struct({
  title: Schema.NonEmptyString.check(
    Schema.isTrimmed(),
    Schema.isPattern(/^[^\r\n]+$/),
  ),
  sectionId: Schema.String.check(
    Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  ),
  contents: Schema.String,
});

/** A shareable assignment. A commented entry documents an optional setting. */
export const EnvExampleEntry = Schema.Struct({
  name: Schema.String.check(Schema.isPattern(/^[A-Z_][A-Z0-9_]*$/)),
  value: Schema.String.check(Schema.isPattern(/^[^\r\n]*$/)),
  comment: Schema.String.check(Schema.isPattern(/^[^\r\n]*$/)),
  commented: Schema.Boolean,
  group: Schema.optionalKey(
    Schema.NonEmptyString.check(
      Schema.isTrimmed(),
      Schema.isPattern(/^[^=\r\n]+$/),
    ),
  ),
});

/** A guide listed in an index when its relative Markdown path exists. */
export const MarkdownGuideLink = Schema.Struct({
  sectionId: MarkdownSection.fields.sectionId,
  path: Schema.String.check(
    Schema.isPattern(/^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.md$/),
  ),
  label: Schema.NonEmptyString.check(Schema.isPattern(/^[^[\]\\\r\n]+$/)),
  description: Schema.NonEmptyString.check(Schema.isPattern(/^[^\r\n]+$/)),
});

/**
 * A Contribution declares a single unit of desired repository state.
 *
 * Tagged union of contribution types:
 * - `file`: Authoritative file content (replaces entire file)
 * - `pkg-json-entry`: Entry in package.json (exports, dependencies, scripts)
 * - `ts-call-arg`: Argument appended to a TypeScript function call
 */
export const Contribution = Schema.TaggedUnion({
  /**
   * Authoritative file content - the complete desired file.
   * Use `conflictOnModify: true` for files like tsconfig.json where
   * modification should surface as a conflict rather than overwrite.
   */
  file: {
    path: Schema.String,
    forEach,
    when,
    contents: Schema.String,
    /** Safely replace this exact previous template; other existing bytes require a decision. */
    previousContents: Schema.optionalKey(Schema.String),
    conflictOnModify: Schema.optional(Schema.Boolean),
    /** Only contribute to a path already present in the captured checkout. */
    existingOnly: Schema.optionalKey(Schema.Boolean),
    /** Seed a missing file unless another file contribution supplies its contents. */
    createOnly: Schema.optionalKey(Schema.Boolean),
  },

  "env-example": {
    path: Schema.String,
    when,
    forEach,
    whenDependency: Schema.optionalKey(
      Schema.Struct({ role: DependencyRole, moduleId: ModuleId }),
    ),
    ...EnvExampleEntry.fields,
  },

  /** Add a missing section to a shared Markdown page. */
  "markdown-section": {
    path: Schema.String,
    forEach,
    when,
    ...MarkdownSection.fields,
  },

  /** List the guides present on disk or created by this selection. */
  "markdown-index": {
    path: Schema.String,
    forEach,
    when,
    contents: Schema.String,
    /** Accepted on v1 catalog documents published before heading-based composition. */
    previousParagraphs: Schema.optionalKey(Schema.Array(Schema.NonEmptyString)),
    guides: Schema.Array(MarkdownGuideLink),
  },

  /**
   * Package.json entry - adds an entry to a specific field.
   * Field determines the JSON path: exports, dependencies, devDependencies, or scripts.
   */
  "pkg-json-entry": {
    path: Schema.String,
    forEach,
    when,
    field: Schema.Literals([
      "exports",
      "dependencies",
      "devDependencies",
      "scripts",
    ]),
    name: Schema.String,
    value: Schema.String,
  },

  "tsconfig-effect-unstable-apis": {
    path: Schema.String,
    forEach,
    when,
    modules: Schema.Array(Schema.NonEmptyString),
  },

  /**
   * TypeScript call argument - appends an argument to a function call
   * and adds the necessary import statement.
   *
   * Used for Layer composition points like Layer.provide(), Layer.mergeAll().
   */
  "ts-call-arg": {
    path: Schema.String,
    forEach,
    when,
    targetVariable: Schema.String,
    functionName: Schema.String,
    requiredCall: Schema.optionalKey(RequiredCall),
    /** Append to the outer call only when its last argument is the expected expression. */
    afterArgument: Schema.optional(Schema.NonEmptyString),
    /** Insert next to the anchor while preserving arguments that follow it. */
    allowFollowingArguments: Schema.optionalKey(Schema.Literal(true)),
    argument: Schema.String,
    import: Schema.Struct({
      moduleSpecifier: Schema.String,
      namedImports: Schema.optional(Schema.Array(Schema.String)),
      defaultImport: Schema.optional(Schema.String),
      namespaceImport: Schema.optional(Schema.String),
    }),
  },

  /**
   * TypeScript object field - adds a property to an object literal argument
   * of a function call on a named variable.
   *
   * Used for composing Schema.Struct fields, Match.tagsExhaustive cases, etc.
   */
  "ts-object-field": {
    path: Schema.String,
    forEach,
    when,
    targetVariable: Schema.String,
    functionName: Schema.String,
    field: Schema.String,
    value: Schema.String,
    import: Schema.optional(
      Schema.Struct({
        moduleSpecifier: Schema.String,
        namedImports: Schema.optional(Schema.Array(Schema.String)),
        defaultImport: Schema.optional(Schema.String),
        namespaceImport: Schema.optional(Schema.String),
      }),
    ),
  },

  /**
   * JSX slot injection - inserts content at a named slot marker in a file.
   *
   * Template files use `@slot:<slotId>` block comments as injection points.
   * Multiple contributions targeting the same slot are concatenated in order.
   * Optionally adds import statements to the top of the file.
   */
  "jsx-slot": {
    path: Schema.String,
    forEach,
    when,
    slotId: Schema.String,
    content: Schema.String,
    import: Schema.optional(
      Schema.Struct({
        moduleSpecifier: Schema.String,
        namedImports: Schema.optional(Schema.Array(Schema.String)),
        defaultImport: Schema.optional(Schema.String),
        namespaceImport: Schema.optional(Schema.String),
      }),
    ),
  },
}).check(
  Schema.makeFilter(
    (contribution) =>
      !("allowFollowingArguments" in contribution) ||
      contribution.afterArgument !== undefined || {
        path: ["allowFollowingArguments"],
        issue: "allowFollowingArguments requires afterArgument",
      },
  ),
);

export type Contribution = typeof Contribution.Type;

const ModuleDependencyTarget = Schema.Union([
  Schema.Literal("self"),
  TargetIdentity,
]);

export type ModuleDependencyTarget = typeof ModuleDependencyTarget.Type;

/**
 * A ModuleDependency declares a requirement that must be satisfied before
 * a module can be attached. Module and capability dependencies can refer to
 * the requesting target with `"self"` or name a target explicitly.
 *
 * Tagged union of dependency types:
 * - `required-target`: Target must exist as a workspace (no specific module required)
 * - `required-module`: Module must be attached to the specified target
 *                      (target existence is implicit - you can't attach a module to a non-existent target)
 * - `required-capability`: Target must have a module that provides a capability
 *                          such as `db-sql`. CLI prompts should resolve this to
 *                          a concrete provider module before Blueprint resolution.
 */
export const ModuleDependency = Schema.TaggedUnion({
  /**
   * Target must exist as a workspace.
   * Use when the dependency is on the target itself, not a specific module.
   */
  "required-target": {
    identity: TargetIdentity,
    role: Schema.optionalKey(DependencyRole),
    fromModule: Schema.optionalKey(ModuleId),
    /** With `fromModule`, accept every connected target instead of exactly one, which is the default. */
    cardinality: Schema.optionalKey(Schema.Literal("many")),
  },

  /**
   * Module must be attached to the specified target.
   * Target existence is implicit - the BlueprintResolver will create both
   * a required-target edge and a required-module edge when resolving.
   */
  "required-module": {
    target: ModuleDependencyTarget,
    moduleId: ModuleId,
    role: Schema.optionalKey(DependencyRole),
    bindingModule: Schema.optionalKey(ModuleId),
  },

  /**
   * Target must have a module that provides the requested capability.
   * Interactive selection resolves this to a concrete provider module before
   * Blueprint resolution; Blueprint treats unresolved capabilities as invalid.
   */
  "required-capability": {
    target: ModuleDependencyTarget,
    capability: ModuleCapability,
    role: Schema.optionalKey(DependencyRole),
  },
});

export type ModuleDependency = typeof ModuleDependency.Type;

/** Resolves a module or capability dependency relative to its requesting target. */
export const bindModuleDependencyTarget = <
  Owner extends { readonly kind: string; readonly name: string },
>(
  requester: Owner,
  reference: ModuleDependencyTarget,
): Owner | TargetIdentity => (reference === "self" ? requester : reference);

const Visibility = Schema.Literals(["public", "internal"]);

export type Visibility = typeof Visibility.Type;

/**
 * Freeform tag for grouping modules into selectable categories.
 * Modules sharing a category are presented as alternatives in prompts.
 */
export const ModuleCategory = Schema.String.pipe(
  Schema.brand("ModuleCategory"),
);

export type ModuleCategory = typeof ModuleCategory.Type;

/**
 * Declares a parent-child relationship between modules on the same target.
 * Used by the TUI to render nested selection trees.
 *
 * - `required` children are auto-selected when the parent is selected (display-only)
 * - `optional` children can be toggled by the user
 *
 * Children must share at least one `supportedOn` rule with their parent.
 */
const ModuleChild = Schema.Struct({
  moduleId: ModuleId,
  requirement: Schema.Literals(["required", "optional"]),
});

export type ModuleChild = typeof ModuleChild.Type;

export const SupportedRuntime = Schema.Literals(["bun", "node", "deno"]);

export type SupportedRuntime = typeof SupportedRuntime.Type;

/** Runtimes assumed when a catalog definition omits compatibility metadata. */
export const defaultSupportedRuntimes: ReadonlyArray<SupportedRuntime> = [
  "bun",
  "node",
];

export const ModuleDefinition = Schema.Struct({
  id: ModuleId,
  title: Schema.String,
  description: Schema.String,
  visibility: Visibility.pipe(
    Schema.optionalKey,
    Schema.withConstructorDefault(Effect.succeed("public" as const)),
  ),
  categories: Schema.Array(ModuleCategory).pipe(
    Schema.optionalKey,
    Schema.withConstructorDefault(Effect.succeed([])),
  ),
  provides: Schema.Array(ModuleCapability).pipe(
    Schema.optionalKey,
    Schema.withConstructorDefault(Effect.succeed([])),
  ),
  configurationValue: Schema.optionalKey(Schema.NonEmptyString),
  configurationDefaults: Schema.optionalKey(Schema.Array(SupportedRuntime)),
  projectDatabase: Schema.optionalKey(
    Schema.Struct({
      title: Schema.NonEmptyString,
      capability: ModuleCapability,
      target: TargetIdentity,
    }),
  ),
  supportedOn: Schema.Array(SupportedOn),
  supportedRuntimes: Schema.optional(Schema.Array(SupportedRuntime)),
  dependencies: Schema.Array(ModuleDependency),
  implies: Schema.Array(ModuleImplication).pipe(
    Schema.optionalKey,
    Schema.withConstructorDefault(Effect.succeed([])),
  ),
  conflictsWith: Schema.Array(ModuleId).pipe(
    Schema.optionalKey,
    Schema.withConstructorDefault(Effect.succeed([])),
  ),
  /**
   * Same-target child modules shown in nested selection UI.
   * Children must share at least one `supportedOn` rule with the parent.
   */
  children: Schema.Array(ModuleChild).pipe(
    Schema.optionalKey,
    Schema.withConstructorDefault(Effect.succeed([])),
  ),
  contributions: Schema.Array(Contribution),
  scripts: Schema.Array(ScriptDefinition).pipe(
    Schema.optionalKey,
    Schema.withConstructorDefault(Effect.succeed([])),
  ),
  nextSteps: Schema.Array(Schema.String).pipe(
    Schema.optionalKey,
    Schema.withConstructorDefault(Effect.succeed([])),
  ),
});

export type ModuleDefinition = typeof ModuleDefinition.Type;

const TargetPlacement = Schema.Struct({
  root: Schema.Literals(["apps", "packages"]),
  defaultDirectory: TargetName.check(Schema.isMinLength(1)),
});

type TargetPlacement = typeof TargetPlacement.Type;

export const TargetDefinition = Schema.Struct({
  kind: TargetKind,
  title: Schema.String,
  description: Schema.String,
  /**
   * Default target name for greenfield non-interactive creation.
   *
   * Used by `create` when an implication needs a missing target and by `add`
   * when the user supplies an empty target name such as
   * `--target server/:server-chat-rpc`. Identity-specific package
   * modules should remain explicit.
   */
  defaultName: Schema.optional(TargetName),
  placement: Schema.optionalKey(TargetPlacement),
  visibility: Visibility.pipe(
    Schema.optionalKey,
    Schema.withConstructorDefault(Effect.succeed("public" as const)),
  ),
  requiredModules: Schema.Array(ModuleId).pipe(
    Schema.optionalKey,
    Schema.withConstructorDefault(Effect.succeed([])),
  ),
  supportedRuntimes: Schema.optional(Schema.Array(SupportedRuntime)),
  contributions: Schema.Array(Contribution),
  scripts: Schema.Array(ScriptDefinition).pipe(
    Schema.optionalKey,
    Schema.withConstructorDefault(Effect.succeed([])),
  ),
  nextSteps: Schema.Array(Schema.String).pipe(
    Schema.optionalKey,
    Schema.withConstructorDefault(Effect.succeed([])),
  ),
}).check(
  Schema.makeFilter(
    ({ kind, defaultName }) =>
      defaultName === undefined ||
      Result.isSuccess(
        Schema.decodeResult(TargetIdentity)({ kind, name: defaultName }),
      ) ||
      "Default target names must be valid for their target kind",
  ),
);

export type TargetDefinition = typeof TargetDefinition.Type;

/** A target or module definition from a Catalog. */
const CatalogDefinition = Schema.Union([TargetDefinition, ModuleDefinition]);

export type CatalogDefinition = typeof CatalogDefinition.Type;

export const CatalogFragment = Schema.Struct({
  targets: Schema.Array(TargetDefinition),
  modules: Schema.Array(ModuleDefinition),
});

export type CatalogFragment = typeof CatalogFragment.Type;

export const CatalogDocument = Schema.Struct({
  formatVersion: Schema.Literal(1),
  catalogId: Schema.NonEmptyString,
  requiredCapabilities: Schema.Array(Schema.String),
  /** Selected sources this document may reference. v1 accepts only the official source. */
  requires: Schema.optionalKey(Schema.Array(Schema.Literal("official"))),
  targets: Schema.Array(TargetDefinition),
  modules: Schema.Array(ModuleDefinition),
});

export type CatalogDocument = typeof CatalogDocument.Type;

/** The Catalog definition an issue belongs to, so authoring tools can locate it. */
export const CatalogIssueSubject = Schema.TaggedUnion({
  module: { id: Schema.String },
  target: { kind: Schema.String },
  document: {},
});

export type CatalogIssueSubject = typeof CatalogIssueSubject.Type;

/** Human label for an issue subject, as used in validation messages. */
export const catalogIssueLabel = (subject: CatalogIssueSubject): string =>
  CatalogIssueSubject.match(subject, {
    module: ({ id }) => `Module ${id}`,
    target: ({ kind }) => `Target ${kind}`,
    document: () => "Catalog",
  });

/** Stable key identifying the definition an issue subject names. */
export const catalogIssueKey = (subject: CatalogIssueSubject): string =>
  CatalogIssueSubject.match(subject, {
    module: ({ id }) => `module:${id}`,
    target: ({ kind }) => `target:${kind}`,
    document: () => "document",
  });

export const CatalogIssueCode = Schema.Literals([
  "invalid-shape",
  "duplicate-id",
  "missing-reference",
  "unsupported-target",
  "unavailable-capability",
  "asymmetric-conflict",
  "finalize-script",
  "undeclared-reference",
  "missing-source",
  "cross-source-conflict",
]);

export type CatalogIssueCode = typeof CatalogIssueCode.Type;

const CatalogIssue = Schema.Struct({
  subject: CatalogIssueSubject,
  code: CatalogIssueCode,
  message: Schema.String,
  fragment: Schema.optional(Schema.Int),
});

export type CatalogIssue = typeof CatalogIssue.Type;

/** An interpreter capability outside the v1 set, or used without being declared. */
export const CatalogCapabilityIssue = Schema.Struct({
  subject: CatalogIssueSubject,
  capability: Schema.String,
});

export class CatalogValidationError extends Schema.TaggedError<
  CatalogValidationError,
  { readonly brand: unique symbol }
>()("CatalogValidationError", { details: Schema.Array(CatalogIssue) }) {
  get issues(): ReadonlyArray<string> {
    return this.details.map((issue) => issue.message);
  }

  override get message(): string {
    return `Invalid catalog: ${this.issues.join("; ")}`;
  }
}

export class CatalogCapabilityError extends Schema.TaggedError<
  CatalogCapabilityError,
  { readonly brand: unique symbol }
>()("CatalogCapabilityError", {
  details: Schema.Array(CatalogCapabilityIssue),
}) {
  get capabilities(): ReadonlyArray<string> {
    return [...new Set(this.details.map((issue) => issue.capability))];
  }

  override get message(): string {
    return `Catalog requires unsupported or undeclared interpreter capabilities: ${this.capabilities.join(", ")}`;
  }
}

const CatalogNode = Schema.TaggedUnion({
  target: {
    definition: TargetDefinition,
  },
  module: {
    definition: ModuleDefinition,
  },
});

export type CatalogNode = typeof CatalogNode.Type;

const CatalogEdge = Schema.Literals([
  "supportedOn",
  "requiredModule",
  "implies",
  "childOf",
]);

export type CatalogEdge = typeof CatalogEdge.Type;

export type CatalogGraph = Graph.DirectedGraph<CatalogNode, CatalogEdge>;

/**
 * A module entry within the catalog tree, showing what it requires and implies
 * so an LLM can understand the consequences of selecting it.
 */
const CatalogTreeModule = Schema.Struct({
  id: ModuleId,
  title: Schema.String,
  description: Schema.String,
  categories: Schema.Array(ModuleCategory),
  requires: Schema.Array(
    Schema.Struct({
      target: ModuleDependencyTarget,
      moduleId: ModuleId,
    }),
  ),
  requiredCapabilities: Schema.Array(
    Schema.Struct({
      target: ModuleDependencyTarget,
      capability: ModuleCapability,
    }),
  ),
  provides: Schema.Array(ModuleCapability),
  implies: Schema.Array(ModuleImplication),
  conflictsWith: Schema.Array(ModuleId),
});

/**
 * A target node in the catalog tree with its available modules nested inside.
 * This makes it trivial to see "for target X, I can pick modules [A, B, C]"
 * along with their dependency/implication edges.
 */
const CatalogTreeTarget = Schema.Struct({
  kind: TargetKind,
  title: Schema.String,
  description: Schema.String,
  requiredModules: Schema.Array(ModuleId),
  modules: Schema.Array(CatalogTreeModule),
});

/**
 * The full catalog as a tree: targets at the top level, modules nested within.
 * Designed for LLM consumption where the question is "what can I select?"
 */
export const CatalogTree = Schema.Struct({
  targets: Schema.Array(CatalogTreeTarget),
});

/** Reserved source name whose URL the application supplies. */
export const OFFICIAL_CATALOG_SOURCE = "official";

/** `catalogId` of the official catalog document. */
export const OFFICIAL_CATALOG_ID = "stack-effect-official";

/** Requests the official catalog variant that supports create-only file contributions. */
export const OFFICIAL_CATALOG_CAPABILITY_QUERY = "capability=create-only";

/** Production URL of the official catalog for the current interpreter. */
export const OFFICIAL_CATALOG_URL = `https://stack-effect.lloydrichards.dev/registry/v1/catalog.json?${OFFICIAL_CATALOG_CAPABILITY_QUERY}`;

/** Production URL of the Labs catalog, which `--catalog labs` names. Labs is a custom source. */
export const LABS_CATALOG_URL =
  "https://stack-effect.lloydrichards.dev/registry/v1/labs.json";

const CatalogSourceName = Schema.String.check(
  Schema.isPattern(/^[a-z][a-z0-9-]{0,31}$/, {
    message:
      "Catalog source names must start with a lowercase letter and contain at most 32 lowercase letters, digits, or hyphens",
  }),
  Schema.makeFilter((name) =>
    name === OFFICIAL_CATALOG_SOURCE
      ? `"${OFFICIAL_CATALOG_SOURCE}" is reserved and takes no url`
      : undefined,
  ),
).pipe(Schema.brand("CatalogSourceName"));

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Absolute https URL, or http on a loopback host for local previews.
 *
 * **When to use**
 *
 * Decode a catalog URL from a flag, a form, or an application setting before
 * fetching it. The decoded value keeps the bytes the user wrote.
 */
export const CatalogSourceUrl = Schema.String.check(
  // Later rules read the parsed URL, so a value that does not parse stops here.
  Schema.makeFilter(
    (value) =>
      (Result.isSuccess(Url.fromString(value)) && !/\s/.test(value)) ||
      `Catalog URL must be absolute, without whitespace: ${value}`,
    undefined,
    true,
  ),
  Schema.makeFilter(
    (value) =>
      !value.includes("#") ||
      `Catalog URL must not contain a fragment: ${value}`,
  ),
  Schema.makeFilter((value) => {
    const url = new URL(value);

    return (
      (url.username === "" && url.password === "") ||
      "Catalog URL must not contain credentials"
    );
  }),
  Schema.makeFilter((value) => {
    const { protocol } = new URL(value);

    return (
      protocol === "https:" ||
      protocol === "http:" ||
      `Catalog URL must use https: ${value}`
    );
  }),
  Schema.makeFilter((value) => {
    const { protocol, hostname } = new URL(value);

    return (
      protocol !== "http:" ||
      LOOPBACK_HOSTS.has(hostname) ||
      `Catalog URL must use https unless it targets a loopback host: ${value}`
    );
  }),
).pipe(Schema.brand("CatalogSourceUrl"));

export type CatalogSourceUrl = typeof CatalogSourceUrl.Type;

const OfficialCatalogSource = Schema.Struct({
  name: Schema.Literal(OFFICIAL_CATALOG_SOURCE),
  url: Schema.optionalKey(Schema.Never),
});

export const CustomCatalogSource = Schema.Struct({
  name: CatalogSourceName,
  url: CatalogSourceUrl,
});

const CatalogSource = Schema.Union([
  OfficialCatalogSource,
  CustomCatalogSource,
]);

export type CatalogSource = typeof CatalogSource.Type;

/** An explicit, non-empty selection. Order is kept for display only. */
export const CatalogSources = Schema.NonEmptyArray(CatalogSource).check(
  Schema.makeFilter((sources) => [
    ...duplicates(sources.map((source) => source.name)).map(
      (name) => `Catalog source ${name} is listed more than once`,
    ),
    ...duplicates(
      sources.flatMap((source) => ("url" in source ? [source.url] : [])),
    ).map((url) => `Catalog URL ${url} is listed under more than one name`),
  ]),
);

export type CatalogSources = typeof CatalogSources.Type;

/** Absent configuration selects only the official source. */
export const defaultCatalogSources: CatalogSources = [
  { name: OFFICIAL_CATALOG_SOURCE },
];

/** `name` for the official source, `name=url` otherwise, as the CLI flag spells it. */
export const formatCatalogSource = (source: CatalogSource): string =>
  "url" in source ? `${source.name}=${source.url}` : source.name;

export const formatCatalogSources = (sources: ReadonlyArray<CatalogSource>) =>
  sources.map(formatCatalogSource).join(", ");

/** Order carries no meaning, so compare selections as sets. */
export const sameCatalogSources = (a: CatalogSources, b: CatalogSources) => {
  const keys = new Set(a.map(formatCatalogSource));

  return (
    a.length === b.length &&
    b.every((source) => keys.has(formatCatalogSource(source)))
  );
};

export const selectsOfficialCatalog = (sources: ReadonlyArray<CatalogSource>) =>
  sources.some((source) => source.name === OFFICIAL_CATALOG_SOURCE);

/** A named source other than the official one; its scripts need explicit trust. */
export const isCustomCatalogSource = (name: string | undefined) =>
  name !== undefined && name !== OFFICIAL_CATALOG_SOURCE;

/**
 * One validated catalog document as a cache stores it.
 *
 * **When to use**
 *
 * Implement a `CatalogCache` adapter, such as a file or IndexedDB store.
 *
 * **Gotchas**
 *
 * Adapters must publish the complete entry atomically and return a copy of
 * `bytes`, so a caller cannot mutate the stored document.
 */
export const CatalogCacheEntry = Schema.Struct({
  sourceUrl: Schema.String,
  bytes: Schema.Uint8Array,
  digest: Schema.String,
  etag: Schema.optional(Schema.String),
  lastModified: Schema.optional(Schema.String),
  validatedAt: Schema.Finite,
});

export type CatalogCacheEntry = typeof CatalogCacheEntry.Type;

/**
 * A cache adapter could not read or write an entry.
 *
 * **When to use**
 *
 * Fail a `CatalogCache` operation with it. Catalog loading treats it as a
 * cache miss or a persistence warning, never as a load failure.
 */
export class CatalogCacheError extends Schema.TaggedError<
  CatalogCacheError,
  { readonly brand: unique symbol }
>()("CatalogCacheError", {
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}

/** The source cannot be fetched as given, such as a URL that is not `http:` or `https:`. */
export class CatalogSourceInvalid extends Schema.TaggedError<
  CatalogSourceInvalid,
  { readonly brand: unique symbol }
>()("CatalogSourceInvalid", {}) {}

/** A transient fetch failure; a cached document may stand in for it. */
export class CatalogUnavailable extends Schema.TaggedError<
  CatalogUnavailable,
  { readonly brand: unique symbol }
>()("CatalogUnavailable", {
  /** The retryable HTTP status the server answered with, if any. */
  status: Schema.optional(Schema.Int),
}) {}

/** The catalog request did not finish within the load timeout. */
export class CatalogTimedOut extends Schema.TaggedError<
  CatalogTimedOut,
  { readonly brand: unique symbol }
>()("CatalogTimedOut", { timeoutMillis: Schema.Int }) {}

/** The server answered with a status that retrying will not fix. */
export class CatalogHttpStatusRejected extends Schema.TaggedError<
  CatalogHttpStatusRejected,
  { readonly brand: unique symbol }
>()("CatalogHttpStatusRejected", { status: Schema.Int }) {}

/** The response is not served as JSON. */
export class CatalogContentTypeInvalid extends Schema.TaggedError<
  CatalogContentTypeInvalid,
  { readonly brand: unique symbol }
>()("CatalogContentTypeInvalid", { contentType: Schema.String }) {}

/** The response is not UTF-8 JSON. */
export class CatalogJsonInvalid extends Schema.TaggedError<
  CatalogJsonInvalid,
  { readonly brand: unique symbol }
>()("CatalogJsonInvalid", {}) {}

/** The JSON is not a valid catalog document. */
export class CatalogDocumentInvalid extends Schema.TaggedError<
  CatalogDocumentInvalid,
  { readonly brand: unique symbol }
>()("CatalogDocumentInvalid", {}) {}

/** The document declares a format version this build cannot read. */
export class CatalogFormatUnsupported extends Schema.TaggedError<
  CatalogFormatUnsupported,
  { readonly brand: unique symbol }
>()("CatalogFormatUnsupported", {}) {}

/** The document requires a capability this build does not support. */
export class CatalogCapabilityUnsupported extends Schema.TaggedError<
  CatalogCapabilityUnsupported,
  { readonly brand: unique symbol }
>()("CatalogCapabilityUnsupported", {}) {}

/** The response exceeds the maximum catalog size. */
export class CatalogContentTooLarge extends Schema.TaggedError<
  CatalogContentTooLarge,
  { readonly brand: unique symbol }
>()("CatalogContentTooLarge", { maxBytes: Schema.Int }) {}

/**
 * Why one catalog source could not be loaded.
 *
 * **When to use**
 *
 * Match on `CatalogLoadError.reason._tag` to choose a message or a retry.
 * Only `CatalogUnavailable` and `CatalogTimedOut` are transient.
 */
const CatalogLoadReason = Schema.Union([
  CatalogSourceInvalid,
  CatalogUnavailable,
  CatalogTimedOut,
  CatalogHttpStatusRejected,
  CatalogContentTypeInvalid,
  CatalogJsonInvalid,
  CatalogDocumentInvalid,
  CatalogFormatUnsupported,
  CatalogCapabilityUnsupported,
  CatalogContentTooLarge,
]);

/**
 * A selected catalog source had no usable document.
 *
 * **When to use**
 *
 * Handle it wherever catalog sources are loaded; `reason` says what went
 * wrong. A failure from `loadSources` names the source in `message` and
 * carries the failure that names the URL as its `cause`.
 */
export class CatalogLoadError extends Schema.TaggedError<
  CatalogLoadError,
  { readonly brand: unique symbol }
>()("CatalogLoadError", {
  reason: CatalogLoadReason,
  sourceUrl: Schema.String,
  message: Schema.String,
  /** Selected source name, when the failure came from `loadSources`. */
  sourceName: Schema.optional(Schema.String),
  cause: Schema.optional(Schema.Defect()),
}) {}

/**
 * A catalog loaded, but from a stale cache or without being cached.
 *
 * **When to use**
 *
 * Show it next to the result so the user knows the catalog may be outdated.
 */
export const CatalogLoadWarning = Schema.Struct({
  kind: Schema.Literals(["stale", "persistence"]),
  sourceUrl: Schema.String,
  lastValidatedAt: Schema.Finite,
  message: Schema.String,
});

export type CatalogLoadWarning = typeof CatalogLoadWarning.Type;

/**
 * One selected source as it was loaded for this operation.
 *
 * **When to use**
 *
 * Report which catalogs an operation used, or persist and compare a selection.
 */
export const LoadedCatalogSource = Schema.Struct({
  name: Schema.String,
  sourceUrl: Schema.String,
  /** Sources this document declares it depends on, such as `official`. */
  requires: Schema.Array(Schema.Literal("official")),
  digest: Schema.String,
  freshness: Schema.Literals(["current", "cached"]),
  warning: Schema.optional(CatalogLoadWarning),
});

export type LoadedCatalogSource = typeof LoadedCatalogSource.Type;

const describeSource = (source: LoadedCatalogSource) =>
  `${source.name} (${source.sourceUrl}, ${
    source.warning?.kind === "stale"
      ? `cached, last validated at ${source.warning.lastValidatedAt} ms since epoch`
      : source.freshness
  })`;

/**
 * Every selected source loaded, but their definitions do not form one catalog.
 *
 * **When to use**
 *
 * Handle it next to `CatalogLoadError` when loading several sources.
 *
 * **Gotchas**
 *
 * When any source came from cache, the message suggests retrying once the
 * sources are reachable, because they may compose after a refresh.
 */
export class CatalogCompositionError extends Schema.TaggedError<
  CatalogCompositionError,
  { readonly brand: unique symbol }
>()("CatalogCompositionError", {
  issues: Schema.Array(CatalogIssue),
  sources: Schema.Array(LoadedCatalogSource),
  cause: Schema.optional(Schema.Defect()),
}) {
  override get message(): string {
    const refreshHint = this.sources.some(
      (source) => source.freshness === "cached",
    )
      ? " Retry when the catalog sources are reachable so they can be refreshed together."
      : "";

    return `Selected catalogs do not compose: ${this.issues
      .map((issue) => issue.message)
      .join(
        "; ",
      )}. Sources: ${this.sources.map(describeSource).join(", ")}.${refreshHint}`;
  }
}
