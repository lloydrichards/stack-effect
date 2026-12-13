import { Order, Schema } from "effect";
import { Blueprint } from "./Blueprint";
import {
  ContributionCondition,
  EnvExampleEntry,
  MarkdownGuideLink,
  MarkdownSection,
  RequiredCall,
  duplicates,
  ModuleId,
  isPackageTargetKind,
  TargetIdentity,
  TargetKey,
} from "./Catalog";
import { RepositoryPath } from "./RepositoryPath";
import { Selection } from "./Selection";
import { StackConfig } from "./StackConfig";

export { RepositoryPath } from "./RepositoryPath";

/**
 * The portable request accepted by planning entry points.
 *
 * A persisted project configuration may supply `config`, so callers can omit
 * it when their entry point has a configuration lookup step.
 */
export const PlanRequest = Schema.Struct({
  selection: Selection,
  config: Schema.optional(StackConfig),
});

export type PlanRequest = typeof PlanRequest.Type;

/**
 * Orders repository paths segment by segment, so a directory's files stay
 * together instead of interleaving with names that share its prefix.
 */
export const RepositoryPathOrder = Order.mapInput(
  Order.Array(Order.String),
  (path: string) => path.split("/"),
);

/** Orders values by their repository `path`. */
export const byPath = Order.mapInput(
  RepositoryPathOrder,
  (input: { path: string }) => input.path,
);

/** The repository root itself, as a repository path. */
export const repositoryRootPath = RepositoryPath.make(".");

/** Builds and decodes the expected kind and fingerprint of a Plan baseline path. */
export const PlanBaselinePath = Schema.TaggedUnion({
  missing: {
    path: RepositoryPath,
    configLink: Schema.optional(Schema.Literal(true)),
  },
  directory: { path: RepositoryPath },
  file: {
    path: RepositoryPath,
    sha256: Schema.String,
    configLink: Schema.optional(Schema.Literal(true)),
  },
});

/** A {@link PlanBaselinePath} describes one path inspected while building a Plan. */
export type PlanBaselinePath = typeof PlanBaselinePath.Type;

const PackageOwner = Schema.Struct({
  path: RepositoryPath,
  name: Schema.NonEmptyString,
});

export type PackageOwner = typeof PackageOwner.Type;

const PlanBaseline = Schema.Struct({
  root: Schema.String,
  paths: Schema.Array(PlanBaselinePath),
  /** Discovered package ownership, retained for stale-Plan verification. */
  packageOwners: Schema.optional(Schema.Array(PackageOwner)),
});

export type PlanBaseline = typeof PlanBaseline.Type;

const ConflictOwner = Schema.Struct({
  ...PackageOwner.fields,
  id: Schema.optionalKey(TargetKey),
});

/** Resolved package owners that claim overlapping directories or names. */
const PackageOwnershipConflict = Schema.Struct({
  owner: ConflictOwner,
  other: ConflictOwner,
});

export class PlanError extends Schema.TaggedError<
  PlanError,
  { readonly brand: unique symbol }
>()("PlanError", {
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
  ownershipConflict: Schema.optionalKey(PackageOwnershipConflict),
  blueprint: Schema.optionalKey(Blueprint),
}) {}

/** The repository changed while a plan was being captured. */
export class CaptureDrift extends Schema.TaggedError<
  CaptureDrift,
  { readonly brand: unique symbol }
>()("CaptureDrift", { message: Schema.String }) {}

const JsonPkgExportsOp = Schema.TaggedStruct("json-pkg-exports", {
  fileType: Schema.tag("json"),
  entries: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      value: Schema.String,
    }),
  ),
});

const JsonPkgDepsOp = Schema.TaggedStruct("json-pkg-deps", {
  fileType: Schema.tag("json"),
  section: Schema.Literals(["dependencies", "devDependencies"]),
  entries: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      value: Schema.String,
    }),
  ),
});

const JsonPkgScriptsOp = Schema.TaggedStruct("json-pkg-scripts", {
  fileType: Schema.tag("json"),
  entries: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      value: Schema.String,
    }),
  ),
});

/**
 * TypeScript Operations - for AST manipulation via ts-morph
 */
const TsAddImportOp = Schema.TaggedStruct("ts-add-import", {
  fileType: Schema.tag("typescript"),
  moduleSpecifier: Schema.String,
  namedImports: Schema.optional(Schema.Array(Schema.String)),
  defaultImport: Schema.optional(Schema.String),
  namespaceImport: Schema.optional(Schema.String),
  typeOnly: Schema.optional(Schema.Boolean),
});

export type TsAddImportOp = typeof TsAddImportOp.Type;

const TsAppendCallArgOp = Schema.TaggedStruct("ts-append-call-arg", {
  fileType: Schema.tag("typescript"),
  targetVariable: Schema.String,
  functionName: Schema.String,
  argument: Schema.String,
  requiredCall: Schema.optionalKey(RequiredCall),
  afterArgument: Schema.optional(Schema.String),
  allowFollowingArguments: Schema.optionalKey(Schema.Literal(true)),
}).check(
  Schema.makeFilter(
    (op) =>
      !op.allowFollowingArguments ||
      op.afterArgument !== undefined || {
        path: ["allowFollowingArguments"],
        issue: "allowFollowingArguments requires afterArgument",
      },
  ),
);

export type TsAppendCallArgOp = typeof TsAppendCallArgOp.Type;

const TsObjectFieldOp = Schema.TaggedStruct("ts-object-field", {
  fileType: Schema.tag("typescript"),
  targetVariable: Schema.String,
  functionName: Schema.String,
  field: Schema.String,
  value: Schema.String,
});

export type TsObjectFieldOp = typeof TsObjectFieldOp.Type;

const TsJsxSlotOp = Schema.TaggedStruct("ts-jsx-slot", {
  fileType: Schema.tag("typescript"),
  slotId: Schema.String,
  content: Schema.String,
});

export type TsJsxSlotOp = typeof TsJsxSlotOp.Type;

const JsonWorkspaceMembersOp = Schema.TaggedStruct("json-workspace-members", {
  fileType: Schema.tag("json"),
  field: Schema.Literals(["workspaces", "workspace"]),
  members: Schema.Array(Schema.String),
});

const JsonCompositionOperation = Schema.Union([
  JsonWorkspaceMembersOp,
  JsonPkgExportsOp,
  JsonPkgDepsOp,
  JsonPkgScriptsOp,
  Schema.TaggedStruct("json-effect-unstable-apis", {
    fileType: Schema.tag("json"),
    modules: Schema.Array(Schema.NonEmptyString),
  }),
]);

const TypeScriptCompositionOperation = Schema.Union([
  TsAddImportOp,
  TsAppendCallArgOp,
  TsObjectFieldOp,
  TsJsxSlotOp,
]);

export type JsonCompositionOperation = typeof JsonCompositionOperation.Type;

export type TypeScriptCompositionOperation =
  typeof TypeScriptCompositionOperation.Type;

const MarkdownSectionOperation = Schema.TaggedStruct("markdown-section", {
  fileType: Schema.tag("markdown"),
  title: MarkdownSection.fields.title,
  headings: Schema.Array(
    Schema.Struct({
      sectionId: MarkdownSection.fields.sectionId,
      heading: Schema.NonEmptyString,
    }),
  ),
  sections: Schema.Array(
    Schema.Struct({
      sectionId: MarkdownSection.fields.sectionId,
      heading: Schema.NonEmptyString,
      contents: MarkdownSection.fields.contents,
    }),
  ),
});

/** A planned insertion of one identified section into a shared Markdown page. */
export type MarkdownSectionOperation = typeof MarkdownSectionOperation.Type;

const MarkdownIndexOperation = Schema.TaggedStruct("markdown-index", {
  fileType: Schema.tag("markdown"),
  heading: Schema.NonEmptyString,
  guides: Schema.Array(
    Schema.Struct({ ...MarkdownGuideLink.fields, installed: Schema.Boolean }),
  ),
});

export type MarkdownIndexOperation = typeof MarkdownIndexOperation.Type;

/** Builds and decodes Plan operations by their file format and edit kind. */
export const CompositionOperation = Schema.Union([
  JsonCompositionOperation,
  TypeScriptCompositionOperation,
  MarkdownSectionOperation,
  MarkdownIndexOperation,
  Schema.TaggedStruct("env-example", {
    fileType: Schema.tag("dotenv"),
    ...EnvExampleEntry.fields,
  }),
]).pipe(Schema.toTaggedUnion("_tag"));

/** A {@link CompositionOperation} edits the contents of a planned file. */
export type CompositionOperation = typeof CompositionOperation.Type;

const PlanEntryClassification = Schema.Literals([
  "create",
  "modify",
  "unchanged",
  "conflict",
]);

export type PlanEntryClassification = typeof PlanEntryClassification.Type;

export const PlanOutcome = Schema.TaggedUnion({
  complete: {
    path: RepositoryPath,
    classification: PlanEntryClassification,
    contents: Schema.String,
  },
  composed: {
    path: RepositoryPath,
    classification: PlanEntryClassification,
    seedContents: Schema.optional(Schema.String),
    operations: Schema.Array(CompositionOperation),
  },
});

export type PlanOutcome = typeof PlanOutcome.Type;

/**
 * A target, or one module on it, whose contribution raised a Plan conflict.
 * A target's own contribution has no `moduleId`.
 */
export const Contributor = Schema.Struct({
  targetKey: TargetKey,
  moduleId: Schema.optionalKey(ModuleId),
});

export type Contributor = typeof Contributor.Type;

/** Orders contributors by target, with a target's own contribution before its modules. */
const contributorOrder = Order.combine(
  Order.mapInput(
    Order.String,
    (contributor: Contributor) => contributor.targetKey,
  ),
  Order.mapInput(
    Order.String,
    (contributor: Contributor) => contributor.moduleId ?? "",
  ),
);

/** The distinct contributors, in `contributorOrder`, so identical inputs produce identical Plans. */
export const sortedContributors = (
  contributors: Iterable<Contributor>,
): ReadonlyArray<Contributor> =>
  Array.from(
    new Map(
      Array.from(contributors, (contributor) => [
        `${contributor.targetKey}\u0000${contributor.moduleId ?? ""}`,
        contributor,
      ]),
    ).values(),
  ).sort(contributorOrder);

const Contributors = Schema.Array(Contributor);

export const PlanConflict = Schema.TaggedUnion({
  exports: {
    path: RepositoryPath,
    name: Schema.String,
    contributors: Contributors,
  },
  dependencies: {
    path: RepositoryPath,
    section: Schema.String,
    name: Schema.String,
    currentVersion: Schema.optionalKey(Schema.String),
    requiredVersion: Schema.optionalKey(Schema.String),
    contributors: Contributors,
  },
  scripts: {
    path: RepositoryPath,
    name: Schema.String,
    contributors: Contributors,
  },
  tsconfig: {
    path: RepositoryPath,
    contributors: Contributors,
  },
  completeFile: {
    path: RepositoryPath,
    contributors: Contributors,
    reason: Schema.optionalKey(Schema.NonEmptyString),
  },
  compositionTargetNotFound: {
    path: RepositoryPath,
    targetVariable: Schema.String,
    functionName: Schema.String,
    contributors: Contributors,
  },
  requiredCallMismatch: {
    path: RepositoryPath,
    targetVariable: Schema.String,
    functionName: Schema.String,
    contributors: Contributors,
  },
  jsxSlotTargetNotFound: {
    path: RepositoryPath,
    slotId: Schema.String,
    contributors: Contributors,
  },
});

export type PlanConflict = typeof PlanConflict.Type;

/**
 * Orders Plan conflicts by kind, then path, then the fields that tell
 * conflicts on one path apart.
 */
const planConflictOrder = Order.combineAll<PlanConflict>([
  Order.mapInput(Order.String, (conflict: PlanConflict) => conflict._tag),
  byPath,
  Order.mapInput(Order.Array(Order.String), (conflict: PlanConflict) =>
    PlanConflict.match(conflict, {
      exports: ({ name }) => [name],
      dependencies: ({ section, name }) => [section, name],
      scripts: ({ name }) => [name],
      tsconfig: () => [],
      completeFile: () => [],
      compositionTargetNotFound: ({ targetVariable, functionName }) => [
        targetVariable,
        functionName,
      ],
      requiredCallMismatch: ({ targetVariable, functionName }) => [
        targetVariable,
        functionName,
      ],
      jsxSlotTargetNotFound: ({ slotId }) => [slotId],
    }),
  ),
]);

const PlanFields = Schema.Struct({
  baseline: PlanBaseline,
  outcomes: Schema.Array(PlanOutcome),
  conflicts: Schema.Array(PlanConflict),
}).check(
  Schema.makeFilter(({ baseline, conflicts, outcomes }) => {
    const baselinePaths = baseline.paths.map((entry) => entry.path);
    const outcomePaths = outcomes.map((outcome) => outcome.path);

    const conflictedOutcomePaths = new Set(
      outcomes
        .filter((outcome) => outcome.classification === "conflict")
        .map((outcome) => outcome.path),
    );

    const conflictPaths = new Set(conflicts.map((conflict) => conflict.path));

    return [
      ...duplicates(baselinePaths).map(
        (path) => `Plan baseline paths must be unique; duplicate path: ${path}`,
      ),
      ...duplicates(outcomePaths).map(
        (path) => `Plan outcome paths must be unique; duplicate path: ${path}`,
      ),
      ...duplicates(conflicts).map(
        (conflict) =>
          `Plan conflict diagnostics must be unique; duplicate ${conflict._tag} conflict at ${conflict.path}`,
      ),
      ...[...conflictPaths].flatMap((path) =>
        conflictedOutcomePaths.has(path)
          ? []
          : [
              `Plan conflict diagnostic path must reference a conflicted outcome: ${path}`,
            ],
      ),
      ...[...conflictedOutcomePaths].flatMap((path) =>
        conflictPaths.has(path)
          ? []
          : [
              `Plan conflicted outcome must have at least one conflict diagnostic: ${path}`,
            ],
      ),
    ];
  }),
  Schema.makeFilter(({ baseline, outcomes }) => {
    const baselinePaths = new Set(baseline.paths.map((entry) => entry.path));

    return outcomes
      .filter((outcome) => !baselinePaths.has(outcome.path))
      .map((outcome) => `Plan baseline does not cover ${outcome.path}`);
  }),
);

/**
 * The repo-aware outcome of applying a Blueprint to the current filesystem.
 *
 * A Plan pairs each contributed file path with a classification (create,
 * modify, unchanged, or conflict) and its resolved contents or composition
 * operations. It also records the inspected repository state and surfaces
 * detected conflicts that require user decisions before execution.
 *
 * The Plan is policy-free: it records what *would* happen but does not make
 * apply decisions. Those belong to the Apply stage via ApplyDecision entries.
 *
 * @category Plan
 * @since 1.0.0
 */
export class Plan extends Schema.Class<Plan, { readonly brand: unique symbol }>(
  "Plan",
)(PlanFields) {
  // fallow-ignore-next-line unused-class-member -- called by projectPlan in Planner
  toSorted(): Plan {
    return new Plan({
      baseline: {
        root: this.baseline.root,
        packageOwners:
          this.baseline.packageOwners === undefined
            ? undefined
            : [...this.baseline.packageOwners].sort(byPath),
        paths: [...this.baseline.paths].sort(byPath),
      },
      outcomes: [...this.outcomes].sort(byPath),
      conflicts: [...this.conflicts].sort(planConflictOrder),
    });
  }
}

const isConfigField = Schema.is(ContributionCondition);

/** Names available to template interpolation. */
export const templateTokenNames = [
  "projectName",
  "scaffoldRecipe",
  "runCommand",
  "workspaceTargets",
  "projectRoot",
  "runtime",
  "packageManager",
  "packageManagerSpec",
  "typescript",
  "workspaceDependency",
  "lint",
  "format",
  "test",
  "monorepo",
  "targetKind",
  "targetName",
  "targetPath",
  "targetPathJson",
  "targetDir",
  "packageName",
  "connectionIdentifier",
] as const;

type TemplateToken = (typeof templateTokenNames)[number];

/** Names available to template conditionals. */
export const templateConditionNames = [
  "module",
  "noModule",
  ...ContributionCondition.literals,
];

type TemplatePart =
  | { kind: "text"; text: string }
  | { kind: "token"; name: string }
  | { kind: "dependency-package"; key: string }
  | { kind: "if"; field: string; value: string | undefined }
  | { kind: "end" };

const parseDirective = (directive: string): TemplatePart | undefined => {
  if (directive === "/if") return { kind: "end" };

  const dependency = /^dependencyPackage=([a-z0-9-]+)\/([a-z0-9-]+)$/.exec(
    directive,
  );

  if (dependency?.[1] && dependency[2])
    return {
      kind: "dependency-package",
      key: `${dependency[1]}/${dependency[2]}`,
    };

  if (/^[A-Za-z][A-Za-z0-9]*$/.test(directive))
    return { kind: "token", name: directive };

  const match = /^#if[ \t]+([A-Za-z][A-Za-z0-9]*)(?:=([\w-]+))?$/.exec(
    directive,
  );

  const field = match?.[1];
  const value = match?.[2];

  if (field === undefined) return undefined;

  if ((field === "module" || field === "noModule") && value === undefined)
    return undefined;

  return { kind: "if", field, value };
};

/** Parse Stack Effect directives and preserve all other text verbatim. */
export const parseTemplate = (
  template: string,
): ReadonlyArray<TemplatePart> | undefined => {
  const parts: Array<TemplatePart> = [];
  let cursor = 0;
  let inConditional = false;

  for (const match of template.matchAll(/\{\{stack:([^{}]*)\}\}|\{\{stack:/g)) {
    const directive =
      match[1] === undefined ? undefined : parseDirective(match[1]);

    if (directive === undefined) return undefined;

    if (directive.kind === (inConditional ? "if" : "end")) return undefined;

    if (directive.kind === "if" || directive.kind === "end")
      inConditional = directive.kind === "if";

    if (match.index > cursor)
      parts.push({ kind: "text", text: template.slice(cursor, match.index) });
    parts.push(directive);
    cursor = match.index + match[0].length;
  }

  if (inConditional) return undefined;

  if (cursor < template.length)
    parts.push({ kind: "text", text: template.slice(cursor) });

  return parts;
};

const isTemplateToken = (name: string): name is TemplateToken =>
  templateTokenNames.some((token) => token === name);

// A conditional treats any non-empty value as truthy.
const flag = (condition: boolean) => (condition ? "true" : "");

const CONFIG_FIELD_VALUES = {
  telemetryEnabled: ({ config }) =>
    flag(Object.values(config.telemetrySignals).some(Boolean)),
  noTelemetry: ({ config }) =>
    flag(!Object.values(config.telemetrySignals).some(Boolean)),
  telemetryTraces: ({ config }) => flag(config.telemetrySignals.traces),
  noTelemetryTraces: ({ config }) => flag(!config.telemetrySignals.traces),
  telemetryLogsOrMetrics: ({ config }) =>
    flag(config.telemetrySignals.logs || config.telemetrySignals.metrics),
  telemetryMetrics: ({ config }) => flag(config.telemetrySignals.metrics),
  telemetryLogs: ({ config }) => flag(config.telemetrySignals.logs),
  hasApps: ({ projectTargets }) =>
    flag(
      projectTargets?.some(
        ({ identity }) =>
          identity.kind !== "workspace" && !isPackageTargetKind(identity.kind),
      ) ?? false,
    ),
  runtime: ({ config }) => config.runtimeName,
  packageManager: ({ config }) => config.packageManagerName,
  typescript: ({ config }) => config.typescriptVersion,
  lint: ({ config }) => config.lint ?? "",
  format: ({ config }) => config.format ?? "",
  test: ({ config }) => config.test ?? "",
  monorepo: ({ config }) => config.monorepo ?? "",
  noMonorepo: ({ config }) => flag(config.monorepo === undefined),
  effectOxlint: ({ config }) =>
    flag(config.typescriptVersion === "7" && config.lint === "oxlint"),
  standaloneOxlint: ({ config }) =>
    flag(config.lint === "oxlint" && config.monorepo !== "vite-plus"),
  standaloneEffectOxlint: ({ config }) =>
    flag(
      config.typescriptVersion === "7" &&
        config.lint === "oxlint" &&
        config.monorepo !== "vite-plus",
    ),
  typescript7Diagnostics: ({ config }) =>
    flag(config.typescriptVersion === "7" && config.lint !== "oxlint"),
} satisfies Record<
  ContributionCondition,
  (context: ContributionTokenContext) => string
>;

const encodeStringLiteral = Schema.encodeSync(
  Schema.fromJsonString(Schema.String),
);

const workspaceTargetTable = (
  projectTargets: ContributionTokenContext["projectTargets"],
): string => {
  const targets =
    projectTargets?.filter(({ identity }) => identity.kind !== "workspace") ??
    [];

  return targets.length === 0
    ? "This workspace has no application yet. Add targets with `stack-effect add`."
    : [
        "| Workspace | Responsibility |",
        "| --- | --- |",
        ...targets.map(({ targetPath, description, hasEnvExample }) => {
          const label = targetPath
            .replace(/[[\]|]/g, "\\$&")
            .replaceAll("\n", " ");

          const href = targetPath
            .split("/")
            .map((segment) =>
              encodeURIComponent(segment)
                .replaceAll("(", "%28")
                .replaceAll(")", "%29"),
            )
            .join("/");

          const example = hasEnvExample
            ? ` · [environment example](${href}/.env.example)`
            : "";

          return `| [${label}](${href})${example} | ${description.replaceAll("|", "\\|").replaceAll("\n", " ")} |`;
        }),
      ].join("\n");
};

const conditionMatches = (
  { field, value }: { field: string; value?: string | undefined },
  context: ContributionTokenContext,
): boolean => {
  if (value !== undefined && (field === "module" || field === "noModule")) {
    const selected = context.moduleIds?.includes(value) ?? false;

    return field === "module" ? selected : !selected;
  }

  const actual = isConfigField(field)
    ? CONFIG_FIELD_VALUES[field](context)
    : "";

  return value === undefined ? actual.length > 0 : actual === value;
};

const renderTemplate = (
  parts: ReadonlyArray<TemplatePart>,
  values: Record<TemplateToken, string>,
  context: ContributionTokenContext,
  atWorkspaceRoot: boolean,
): string => {
  let included = true;
  let omitSlash = false;
  let rendered = "";

  for (const part of parts) {
    if (part.kind === "if") {
      included = conditionMatches(part, context);
      continue;
    }

    if (part.kind === "end") {
      included = true;
      continue;
    }

    if (!included) continue;

    if (part.kind === "text") {
      rendered +=
        omitSlash && part.text.startsWith("/") ? part.text.slice(1) : part.text;
      omitSlash = false;
      continue;
    }

    if (part.kind === "dependency-package") {
      rendered +=
        context.dependencyPackages?.[part.key] ??
        `{{stack:dependencyPackage=${part.key}}}`;
      omitSlash = false;
      continue;
    }

    rendered += isTemplateToken(part.name)
      ? values[part.name]
      : `{{stack:${part.name}}}`;
    // Workspace paths omit the separator along with the empty prefix.
    omitSlash =
      atWorkspaceRoot &&
      (part.name === "targetDir" || part.name === "targetPath");
  }

  return rendered;
};

export class ContributionTokenContext extends Schema.Class<
  ContributionTokenContext,
  { readonly brand: unique symbol }
>("ContributionTokenContext")({
  identity: TargetIdentity,
  targetPath: RepositoryPath,
  config: StackConfig,
  moduleIds: Schema.optional(Schema.Array(Schema.String)),
  scaffoldRecipe: Schema.optional(Schema.String),
  dependencyPackages: Schema.optional(
    Schema.Record(Schema.String, Schema.String),
  ),
  /** The connected target a `forEach` contribution is being repeated for. */
  connectionIdentifier: Schema.optional(Schema.String),
  projectTargets: Schema.optional(
    Schema.Array(
      Schema.Struct({
        identity: TargetIdentity,
        targetPath: RepositoryPath,
        description: Schema.String,
        hasEnvExample: Schema.optionalKey(Schema.Boolean),
      }),
    ),
  ),
}) {
  /** Whether the named contribution condition is true in this rendering context. */
  matchesCondition(field: ContributionCondition): boolean {
    return conditionMatches({ field }, this);
  }

  /**
   * Render namespaced directives using the current target and configuration.
   * `renderPath` also wraps user-chosen names, so Finalize can shell-quote them.
   */
  resolve(
    template: string,
    renderPath: (path: string) => string = (path) => path,
  ): string {
    const resolvedTargetName = this.identity.hasExplicitName()
      ? this.identity.name
      : this.identity.kind;

    const targetPath = this.targetPath;

    const parts = parseTemplate(template);

    if (parts === undefined || parts.every((part) => part.kind === "text"))
      return template;

    const projectRoot =
      targetPath === "."
        ? "."
        : targetPath
            .split("/")
            .map(() => "..")
            .join("/");

    const renderedTargetPath = targetPath === "." ? "" : renderPath(targetPath);

    const values = {
      targetKind: this.identity.kind,
      targetName: renderPath(resolvedTargetName),
      packageName: renderPath(this.identity.toPackageName()),
      runtime: this.config.runtimeName,
      packageManager: this.config.packageManagerName,
      packageManagerSpec: this.config.packageManagerSpec,
      typescript: this.config.typescriptVersion,
      workspaceDependency: this.config.workspaceDependency,
      projectName: renderPath(this.config.name),
      lint: this.config.lint ?? "",
      format: this.config.format ?? "",
      test: this.config.test ?? "",
      monorepo: this.config.monorepo ?? "",
      targetDir: renderedTargetPath,
      targetPath: renderedTargetPath,
      targetPathJson: encodeStringLiteral(targetPath),
      runCommand:
        this.config.runtimeName === "deno"
          ? "deno task"
          : `${this.config.packageManagerName} run`,
      projectRoot,
      workspaceTargets: workspaceTargetTable(this.projectTargets),
      scaffoldRecipe: this.scaffoldRecipe ?? "",
      // Left as written outside a `forEach` repetition, like an unknown token.
      connectionIdentifier:
        this.connectionIdentifier ?? "{{stack:connectionIdentifier}}",
    } satisfies Record<TemplateToken, string>;

    return renderTemplate(parts, values, this, targetPath === ".");
  }
}
