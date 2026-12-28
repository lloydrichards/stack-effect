import { RequiredCall } from "@repo/domain/Catalog";
import {
  CompositionOperation,
  Contributor,
  PlanConflict,
  type PlanEntryClassification,
  PlanError,
  PlanOutcome,
  RepositoryPath,
  sortedContributors,
} from "@repo/domain/Plan";
import {
  Array as Arr,
  Effect,
  Equal,
  Match,
  Option,
  Predicate,
  Result,
  Schema,
} from "effect";
import { minimatch } from "minimatch";
import { ts } from "ts-morph";
import * as Composition from "./composition";
import { findJsxSlotMarker, makeJsxSourceFile } from "./jsxSlot";
import type { RepositoryEntry } from "./repositoryState";
import {
  findMissingCompositionTargets,
  RequiredCallMismatch,
} from "./typeScriptComposition";

const BYTE_ORDER_MARK = "\uFEFF";

/**
 * Apply reads text without a leading byte order mark, so Plan compares text
 * that way too.
 *
 * @internal
 */
export const withoutByteOrderMark = (text: string) =>
  text.startsWith(BYTE_ORDER_MARK) ? text.slice(BYTE_ORDER_MARK.length) : text;

/** @internal */
export const PlanningIntentImport = Schema.Struct({
  moduleSpecifier: Schema.String,
  namedImports: Schema.Union([Schema.Array(Schema.String), Schema.Undefined]),
  defaultImport: Schema.Union([Schema.String, Schema.Undefined]),
  namespaceImport: Schema.Union([Schema.String, Schema.Undefined]),
});

/** @internal */
export type PlanningIntentImport = typeof PlanningIntentImport.Type;

const PlanningIntentComposition = Schema.Struct({
  targetVariable: Schema.String,
  functionName: Schema.String,
  requiredCall: Schema.optional(RequiredCall),
  afterArgument: Schema.optional(Schema.String),
  allowFollowingArguments: Schema.optional(Schema.Literal(true)),
  argument: Schema.String,
  import: PlanningIntentImport,
  contributors: Schema.Array(Contributor),
});

type PlanningIntentComposition = typeof PlanningIntentComposition.Type;

const PlanningIntentObjectField = Schema.Struct({
  targetVariable: Schema.String,
  functionName: Schema.String,
  field: Schema.String,
  value: Schema.String,
  import: Schema.Union([PlanningIntentImport, Schema.Undefined]),
  contributors: Schema.Array(Contributor),
});

type PlanningIntentObjectField = typeof PlanningIntentObjectField.Type;

const PlanningIntentJsxSlot = Schema.Struct({
  slotId: Schema.String,
  content: Schema.String,
  import: Schema.Union([PlanningIntentImport, Schema.Undefined]),
  contributors: Schema.Array(Contributor),
});

type PlanningIntentJsxSlot = typeof PlanningIntentJsxSlot.Type;

const PlanningIntentNamedValue = Schema.Struct({
  name: Schema.String,
  value: Schema.String,
  contributors: Schema.Array(Contributor),
});

const PlanningIntentPackageJsonDependency = Schema.Struct({
  section: Schema.Literals(["dependencies", "devDependencies"]),
  name: Schema.String,
  value: Schema.String,
  contributors: Schema.Array(Contributor),
});

type PlanningIntentPackageJsonDependency =
  typeof PlanningIntentPackageJsonDependency.Type;

/** Authoritative contents that a merge case writes before its operations when the path is missing. */
const PlanningIntentSeed = Schema.Union([Schema.String, Schema.Undefined]);

const PlanningIntentTextPath = Schema.TaggedStruct("editableText", {
  path: RepositoryPath,
  seed: Schema.String,
  operations: Schema.Array(
    Schema.Union([
      CompositionOperation.cases["markdown-section"],
      CompositionOperation.cases["markdown-index"],
      CompositionOperation.cases["env-example"],
    ]),
  ),
  contributors: Schema.Array(Contributor),
});

const PlanningIntentAuthoritativePath = Schema.TaggedStruct("authoritative", {
  path: RepositoryPath,
  contents: Schema.String,
});

/** Authoritative contents that must not replace a different existing file. */
const PlanningIntentConflictOnModifyPath = Schema.TaggedStruct(
  "conflictOnModify",
  {
    path: RepositoryPath,
    contents: Schema.String,
    previousContents: Schema.optional(Schema.String),
    contributors: Schema.Array(Contributor),
  },
);

const PlanningIntentPackageJsonPath = Schema.TaggedStruct("packageJson", {
  path: RepositoryPath,
  seed: PlanningIntentSeed,
  exports: Schema.Array(PlanningIntentNamedValue),
  dependencies: Schema.Array(PlanningIntentPackageJsonDependency),
  scripts: Schema.Array(PlanningIntentNamedValue),
});

type PlanningIntentPackageJsonPath = typeof PlanningIntentPackageJsonPath.Type;

const PlanningIntentEffectUnstableApisPath = Schema.TaggedStruct(
  "effectUnstableApis",
  {
    path: RepositoryPath,
    seed: PlanningIntentSeed,
    modules: Schema.Array(Schema.NonEmptyString),
  },
);

type PlanningIntentEffectUnstableApisPath =
  typeof PlanningIntentEffectUnstableApisPath.Type;

const PackageManifest = Schema.Struct({
  files: Schema.optional(Schema.Unknown),
  exports: Schema.optional(Schema.Unknown),
  scripts: Schema.optional(Schema.Unknown),
  dependencies: Schema.optional(Schema.Unknown),
  devDependencies: Schema.optional(Schema.Unknown),
});

type PackageManifest = typeof PackageManifest.Type;

const decodePackageManifest = Schema.decodeOption(
  Schema.fromJsonString(PackageManifest),
);

const readPackageManifest = (contents: string) =>
  Option.getOrUndefined(decodePackageManifest(contents));

const PlanningIntentTsCompositionPath = Schema.TaggedStruct("tsComposition", {
  path: RepositoryPath,
  seed: PlanningIntentSeed,
  compositions: Schema.Array(PlanningIntentComposition),
  objectFields: Schema.Array(PlanningIntentObjectField),
});

type PlanningIntentTsCompositionPath =
  typeof PlanningIntentTsCompositionPath.Type;

const PlanningIntentJsxSlotPath = Schema.TaggedStruct("jsxSlot", {
  path: RepositoryPath,
  seed: PlanningIntentSeed,
  jsxSlots: Schema.Array(PlanningIntentJsxSlot),
});

/**
 * The planning intent for one path, decided once from the contributions that target it.
 *
 * @internal
 */
export const PlanningIntentPath = Schema.Union([
  PlanningIntentAuthoritativePath,
  PlanningIntentTextPath,
  PlanningIntentConflictOnModifyPath,
  PlanningIntentPackageJsonPath,
  PlanningIntentEffectUnstableApisPath,
  PlanningIntentTsCompositionPath,
  PlanningIntentJsxSlotPath,
]).pipe(Schema.toTaggedUnion("_tag"));

/** @internal */
export type PlanningIntentPath = typeof PlanningIntentPath.Type;

type PathAssessment = {
  classification: PlanEntryClassification;
  conflicts: ReadonlyArray<PlanConflict>;
};

type ManifestEntriesAssessment = {
  conflicts: ReadonlyArray<PlanConflict>;
  hasChanges: boolean;
};

const DEPENDENCY_SECTIONS = ["dependencies", "devDependencies"] as const;

const generatedDenoTask =
  /^deno (?:(?:run (?:--watch )?(?:--env-file=\.env )?)|compile )--allow-env --allow-net --allow-read --allow-write(?: --output dist\/[\w.-]+)? src\/index\.ts$/;

// Only exact commands shipped by the previous catalog can be upgraded without a decision.
const previousGeneratedScript = (
  path: RepositoryPath,
  { name, value }: { name: string; value: string },
) => {
  if (
    path === "package.json" &&
    name === "dev" &&
    value ===
      'vp run --filter "mcp-ui*..." --filter "!./" build && vp run --filter "*" --filter "!./" --parallel --no-cache dev'
  )
    return "vp run -r --parallel --no-cache dev";

  if (name === "db:migrate" || name === "db:health") {
    const file = `scripts/${name.slice(3)}.ts`;

    if (value === `node --env-file-if-exists=.env --import tsx ${file}`)
      return `node --import tsx ${file}`;
    const permissions = "--allow-env --allow-read --allow-write";

    for (const extra of ["--allow-ffi", "--allow-net"]) {
      if (value === `deno run --env-file=.env ${permissions} ${extra} ${file}`)
        return `deno run ${permissions} ${extra} ${file}`;
    }

    return undefined;
  }

  if (name !== "dev" && name !== "dev:watch" && name !== "workflow:run")
    return undefined;

  if (
    name === "dev" &&
    value === "node --env-file-if-exists=.env --import tsx src/index.ts"
  )
    return "tsx src/index.ts";

  if (
    name !== "workflow:run" &&
    value === "node --watch --env-file-if-exists=.env --import tsx src/index.ts"
  )
    return "tsx watch src/index.ts";

  if (
    /^deno run (?:--watch )?--env-file=\.env --allow-env --allow-net --allow-read --allow-write(?: --allow-ffi)? src\/index\.ts$/.test(
      value,
    )
  )
    return value.replace("--env-file=.env ", "");

  return undefined;
};

/** @internal */
export const preserveDenoSqlitePermissions = (
  planningPath: PlanningIntentPath,
  snapshotPath: RepositoryEntry | undefined,
): PlanningIntentPath => {
  if (
    !Predicate.isTagged(planningPath, "packageJson") ||
    planningPath.scripts.length === 0 ||
    !Predicate.isTagged(snapshotPath, "file")
  ) {
    return planningPath;
  }

  const scripts = readPackageManifest(snapshotPath.contents)?.scripts;

  if (!isFlatStringRecord(scripts)) return planningPath;

  // An incremental selection can omit the module that granted FFI. Preserve
  // the exact generated variant so unrelated manifest entries can still merge.
  return {
    ...planningPath,
    scripts: planningPath.scripts.map((entry) => {
      const existing = scripts[entry.name];

      if (!generatedDenoTask.test(entry.value)) return entry;

      const withFfi = entry.value.replace(
        "--allow-write",
        "--allow-write --allow-ffi",
      );

      return existing === withFfi ||
        existing === withFfi.replace("--env-file=.env ", "")
        ? { ...entry, value: withFfi }
        : entry;
    }),
  };
};

const publishableBuild = "node scripts/clean.mjs && tsc -p tsconfig.build.json";
const isPackageFiles = Schema.is(Schema.Array(Schema.String));

const isPacked = (files: ReadonlyArray<string>, value: string) => {
  const path = value.slice(2);
  const parts = path.split("/");

  const directories = parts
    .slice(0, -1)
    .map((_, index) => parts.slice(0, index + 1).join("/"));

  const candidates = [...directories, path];

  const matchingRules = files.flatMap((entry) => {
    const excludes = entry.startsWith("!");
    const rule = excludes ? entry.slice(1) : entry.replace(/^\.\//u, "");
    const anchored = rule.startsWith("/");
    const directoryOnly = rule.endsWith("/");
    const pattern = rule.replace(/^\//u, "").replace(/\/$/u, "");

    if (pattern.length > 65_536) return [];

    const parsed = { directoryOnly, excludes, pattern };

    if (!excludes && directories.includes(pattern)) return [parsed];

    if (!excludes && directoryOnly) return [];

    // npm treats a bare * as include-all and expands a terminal /* recursively.
    const recursive = pattern === "*" || pattern.endsWith("/*");

    const glob =
      !excludes && recursive && !directoryOnly ? `${pattern}*` : pattern;

    const exclusionPaths = directoryOnly ? directories : candidates;
    const paths = excludes ? exclusionPaths : [path];

    const matches = paths.some((candidate) =>
      minimatch(candidate, glob, {
        dot: true,
        nonegate: true,
        nocomment: true,
        nocase: excludes,
        matchBase: excludes && !anchored,
        platform: "linux",
      }),
    );

    return matches ? [parsed] : [];
  });

  // npm applies rules for exact files after the broader pack patterns.
  const exactRules = matchingRules.filter(
    ({ directoryOnly, pattern }) => !directoryOnly && pattern === path,
  );

  const rule = exactRules.at(-1) ?? matchingRules.at(-1);

  if (rule === undefined) return false;

  if (exactRules.some(({ excludes }) => excludes !== rule.excludes))
    return undefined;

  // Whether a differently cased literal is an exact file depends on the filesystem.
  const lowerPath = path.toLowerCase();

  const caseDependentExclusion = matchingRules.some(
    ({ directoryOnly, excludes, pattern }) =>
      !directoryOnly &&
      excludes &&
      pattern !== path &&
      pattern.toLowerCase() === lowerPath,
  );

  return !rule.excludes && caseDependentExclusion ? undefined : !rule.excludes;
};

const BuildConfig = Schema.Struct({
  compilerOptions: Schema.optional(
    Schema.Struct({
      outDir: Schema.optional(Schema.Unknown),
      rootDir: Schema.optional(Schema.Unknown),
      noEmit: Schema.optional(Schema.Unknown),
      emitDeclarationOnly: Schema.optional(Schema.Unknown),
    }),
  ),
  include: Schema.optional(Schema.Unknown),
  exclude: Schema.optional(Schema.Unknown),
  files: Schema.optional(Schema.Unknown),
});

type BuildConfig = typeof BuildConfig.Type;

const isBuildConfig = Schema.is(BuildConfig);

const readBuildConfig = (buildConfig: RepositoryEntry | undefined) => {
  if (!Predicate.isTagged(buildConfig, "file")) return undefined;

  const parsed = ts.parseConfigFileTextToJson(
    buildConfig.path,
    buildConfig.contents,
  );

  const config: unknown = parsed.config;

  return parsed.error === undefined && isBuildConfig(config)
    ? config
    : undefined;
};

const packageRelativeDirectory = /^(?:[\w-]+\/)*[\w-]+$/u;

const generatedBuildExcludes = new Set([
  "dist",
  "node_modules",
  "**/*.test.ts",
]);

const compiledSourceDirectory = (config: BuildConfig | undefined) => {
  const options = config?.compilerOptions;
  const include = config?.include;
  const exclude = config?.exclude;

  if (
    options === undefined ||
    !isPackageFiles(include) ||
    include.length !== 1 ||
    include[0] !== "src/**/*.ts" ||
    !isPackageFiles(exclude) ||
    exclude.some((pattern) => !generatedBuildExcludes.has(pattern)) ||
    config?.files !== undefined
  )
    return undefined;

  const { outDir, rootDir } = options;

  if (
    !Predicate.isString(outDir) ||
    !packageRelativeDirectory.test(outDir) ||
    (rootDir !== "src" && rootDir !== ".") ||
    options.noEmit !== false ||
    options.emitDeclarationOnly === true
  )
    return undefined;

  return rootDir === "." ? `${outDir}/src` : outDir;
};

const sourceExport = /^\.\/src\/((?:[\w-][\w.-]*\/)*[\w-][\w.-]*)\.ts$/u;

/** @internal */
export const compiledExportConfigPath = (
  path: RepositoryPath,
  values: ReadonlyArray<string>,
) =>
  (path === "package.json" || path.endsWith("/package.json")) &&
  values.some((value) => sourceExport.test(value))
    ? RepositoryPath.make(
        path.replace(/package\.json$/u, "tsconfig.build.json"),
      )
    : undefined;

const packageExportCandidates = (
  intent: PlanningIntentPath,
  snapshotPaths: ReadonlyMap<string, RepositoryEntry>,
) => {
  const manifestFile = snapshotPaths.get(intent.path);

  if (!Predicate.isTagged(intent, "packageJson")) return undefined;

  const configPath = compiledExportConfigPath(
    intent.path,
    intent.exports.map(({ value }) => value),
  );

  if (!Predicate.isTagged(manifestFile, "file") || configPath === undefined)
    return undefined;

  const manifest = readPackageManifest(manifestFile.contents);
  const scripts = manifest?.scripts;

  if (!isFlatStringRecord(scripts) || scripts["build"] !== publishableBuild)
    return undefined;

  const compiledDirectory = compiledSourceDirectory(
    readBuildConfig(snapshotPaths.get(configPath)),
  );

  const candidates = intent.exports.map((entry) => {
    const source = sourceExport.exec(entry.value)?.[1];

    const matchesSource =
      source !== undefined &&
      !source.endsWith(".test") &&
      !source.endsWith(".d");

    const compiled =
      matchesSource && compiledDirectory !== undefined
        ? `./${compiledDirectory}/${source}.js`
        : undefined;

    return { entry, matchesSource, compiled };
  });

  return { intent, files: manifest?.files, candidates };
};

const nestedPackIgnorePaths = (
  manifestPath: RepositoryPath,
  exportPath: string,
) => {
  const packagePath = manifestPath.slice(0, -"package.json".length);

  const directories = collectAncestorPaths(
    RepositoryPath.make(exportPath.slice(2)),
  );

  return directories.flatMap((directory) => [
    RepositoryPath.make(`${packagePath}${directory}/.npmignore`),
    RepositoryPath.make(`${packagePath}${directory}/.gitignore`),
  ]);
};

/** @internal */
export const compiledExportIgnorePaths = (
  intent: PlanningIntentPath,
  snapshotPaths: ReadonlyMap<string, RepositoryEntry>,
): ReadonlyArray<RepositoryPath> =>
  packageExportCandidates(intent, snapshotPaths)?.candidates.flatMap(
    ({ entry, matchesSource, compiled }) =>
      matchesSource
        ? [
            ...nestedPackIgnorePaths(intent.path, entry.value),
            ...(compiled === undefined
              ? []
              : nestedPackIgnorePaths(intent.path, compiled)),
          ]
        : [],
  ) ?? [];

/** @internal */
export const useCompiledPackageExports = Effect.fnUntraced(function* (
  planningPath: PlanningIntentPath,
  snapshotPaths: ReadonlyMap<string, RepositoryEntry>,
) {
  const layout = packageExportCandidates(planningPath, snapshotPaths);

  if (layout === undefined) return planningPath;
  const { intent, files, candidates } = layout;

  if (!isPackageFiles(files)) {
    return yield* new PlanError({
      message: `Cannot infer packed exports for ${intent.path}. Declare the files that the library publishes in package.json.`,
    });
  }

  const packs = (path: string) => {
    const packed = isPacked(files, path);

    if (packed !== true) return packed;

    // A nested ignore can override files. Leave that export to the package author.
    return nestedPackIgnorePaths(intent.path, path).every((ignore) =>
      Predicate.isTagged(snapshotPaths.get(ignore), "missing"),
    )
      ? true
      : undefined;
  };

  const exports = yield* Effect.forEach(
    candidates,
    ({ entry, matchesSource, compiled }) => {
      if (!matchesSource) return Effect.succeed(entry);

      const packsCompiled = compiled === undefined ? false : packs(compiled);

      if (compiled !== undefined && packsCompiled)
        return Effect.succeed({ ...entry, value: compiled });

      if (packsCompiled === false && packs(entry.value))
        return Effect.succeed(entry);

      const packedPaths =
        compiled === undefined ? entry.value : `${compiled} or ${entry.value}`;

      return Effect.fail(
        new PlanError({
          message: `Cannot add export ${entry.name} to ${intent.path}. Check tsconfig.build.json, package.json files, and nested pack ignore files for ${packedPaths}.`,
        }),
      );
    },
  );

  return { ...intent, exports };
});

const importOperation = (
  planningImport: PlanningIntentImport,
): CompositionOperation =>
  CompositionOperation.cases["ts-add-import"].make(planningImport);

const effectUnstableApisOperations = (
  intent: PlanningIntentEffectUnstableApisPath,
) =>
  intent.modules.length === 0
    ? []
    : [
        CompositionOperation.cases["json-effect-unstable-apis"].make({
          modules: intent.modules,
        }),
      ];

const optionalImportOperation = (
  planningImport: PlanningIntentImport | undefined,
) => (planningImport === undefined ? [] : [importOperation(planningImport)]);

const appendCallArgOperation = (
  composition: PlanningIntentComposition,
): CompositionOperation =>
  CompositionOperation.cases["ts-append-call-arg"].make({
    targetVariable: composition.targetVariable,
    functionName: composition.functionName,
    argument: composition.argument,
    ...(composition.requiredCall && { requiredCall: composition.requiredCall }),
    ...(composition.allowFollowingArguments && {
      allowFollowingArguments: composition.allowFollowingArguments,
    }),
    ...(composition.afterArgument !== undefined && {
      afterArgument: composition.afterArgument,
    }),
  });

const objectFieldOperation = (
  objectField: PlanningIntentObjectField,
): CompositionOperation =>
  CompositionOperation.cases["ts-object-field"].make({
    targetVariable: objectField.targetVariable,
    functionName: objectField.functionName,
    field: objectField.field,
    value: objectField.value,
  });

const jsxSlotOperation = (
  jsxSlot: PlanningIntentJsxSlot,
): CompositionOperation =>
  CompositionOperation.cases["ts-jsx-slot"].make({
    slotId: jsxSlot.slotId,
    content: jsxSlot.content,
  });

const nonEmptyOperation = (
  operation: CompositionOperation & { entries: ReadonlyArray<unknown> },
) => (operation.entries.length === 0 ? [] : [operation]);

const packageJsonOperations = (intent: PlanningIntentPackageJsonPath) => [
  ...nonEmptyOperation(
    CompositionOperation.cases["json-pkg-exports"].make({
      entries: intent.exports.map(({ name, value }) => ({ name, value })),
    }),
  ),
  ...DEPENDENCY_SECTIONS.flatMap((section) =>
    nonEmptyOperation(
      CompositionOperation.cases["json-pkg-deps"].make({
        section,
        entries: intent.dependencies
          .filter((dependency) => dependency.section === section)
          .map(({ name, value }) => ({ name, value })),
      }),
    ),
  ),
  ...nonEmptyOperation(
    CompositionOperation.cases["json-pkg-scripts"].make({
      entries: intent.scripts,
    }),
  ),
];

const typeScriptOperations = (intent: PlanningIntentTsCompositionPath) => [
  ...intent.compositions.flatMap((composition) => [
    importOperation(composition.import),
    appendCallArgOperation(composition),
  ]),
  ...intent.objectFields.flatMap((objectField) => [
    ...optionalImportOperation(objectField.import),
    objectFieldOperation(objectField),
  ]),
];

/** @internal */
export const toPlannedFileOutcome = ({
  planningPath,
  classification,
}: {
  planningPath: PlanningIntentPath;
  classification: PlanEntryClassification;
}): PlanOutcome => {
  const complete = ({
    path,
    contents,
  }: {
    path: RepositoryPath;
    contents: string;
  }) => PlanOutcome.cases.complete.make({ path, classification, contents });

  const composed = (
    { path, seed }: { path: RepositoryPath; seed: string | undefined },
    operations: ReadonlyArray<CompositionOperation>,
  ) =>
    PlanOutcome.cases.composed.make({
      path,
      classification,
      seedContents: seed,
      operations,
    });

  return Match.valueTags(planningPath, {
    authoritative: complete,
    editableText: (intent) => composed(intent, intent.operations),
    conflictOnModify: complete,
    packageJson: (intent) => composed(intent, packageJsonOperations(intent)),
    effectUnstableApis: (intent) =>
      composed(intent, effectUnstableApisOperations(intent)),
    tsComposition: (intent) => composed(intent, typeScriptOperations(intent)),
    jsxSlot: (intent) =>
      composed(
        intent,
        intent.jsxSlots.flatMap((jsxSlot) => [
          ...optionalImportOperation(jsxSlot.import),
          jsxSlotOperation(jsxSlot),
        ]),
      ),
  });
};

// Earlier operations can change the sibling before a guarded argument is added.
const assessGuardedComposition = Effect.fnUntraced(function* (
  intent: PlanningIntentTsCompositionPath,
  existing: string | undefined,
) {
  const contents = existing ?? intent.seed;

  if (contents === undefined) return;

  const replay = yield* Effect.result(
    Composition.compose(intent.path, contents, typeScriptOperations(intent)),
  );

  if (Result.isSuccess(replay))
    return assessContents({ contents: replay.success }, existing);

  const failure = replay.failure.cause;

  if (!(failure instanceof RequiredCallMismatch)) return;
  const { guard } = failure;

  const contributors = intent.compositions
    .filter(
      (edit) =>
        edit.targetVariable === failure.targetVariable &&
        Equal.equals(edit.requiredCall, guard),
    )
    .flatMap((edit) => edit.contributors);

  return createPathAssessment({
    classification: "conflict",
    conflicts: [
      PlanConflict.cases.requiredCallMismatch.make({
        path: intent.path,
        targetVariable: guard.targetVariable,
        functionName: guard.functionName,
        contributors: sortedContributors(contributors),
      }),
    ],
  });
});

/** @internal */
export const assess = Effect.fnUntraced(function* ({
  planningPath,
  snapshotPath,
}: {
  planningPath: PlanningIntentPath;
  snapshotPath: RepositoryEntry | undefined;
}) {
  const existingContents = yield* getExistingFileContents(
    planningPath.path,
    snapshotPath,
  );

  if (Predicate.isTagged(planningPath, "editableText")) {
    if (existingContents === undefined)
      return createPathAssessment({ classification: "create" });

    const replay = yield* Effect.result(
      Composition.compose(
        planningPath.path,
        existingContents,
        planningPath.operations,
      ),
    );

    return Result.isSuccess(replay)
      ? assessContents({ contents: replay.success }, existingContents)
      : createPathAssessment({
          classification: "conflict",
          conflicts: [
            planConflict.completeFile(
              planningPath.path,
              planningPath.contributors,
              replay.failure.message,
            ),
          ],
        });
  }

  if (Predicate.isTagged(planningPath, "effectUnstableApis")) {
    const { path, seed } = planningPath;
    const contents = existingContents ?? seed;

    if (!path.endsWith(".json") || contents === undefined) {
      return yield* new PlanError({
        message: `Cannot merge Effect allowedUnstableApis in ${path}. Expected an existing or seeded JSON file.`,
      });
    }

    const composed = yield* Composition.compose(
      path,
      contents,
      effectUnstableApisOperations(planningPath),
    ).pipe(
      Effect.mapError(
        (cause) =>
          new PlanError({
            message: `Cannot merge Effect allowedUnstableApis in ${path}.`,
            cause,
          }),
      ),
    );

    if (existingContents === undefined)
      return createPathAssessment({ classification: "create" });

    return createPathAssessment({
      classification: composed === existingContents ? "unchanged" : "modify",
    });
  }

  if (
    Predicate.isTagged(planningPath, "tsComposition") &&
    planningPath.compositions.some((edit) => edit.requiredCall)
  ) {
    const assessment = yield* assessGuardedComposition(
      planningPath,
      existingContents,
    );

    if (assessment) return assessment;
  }

  return Match.valueTags(planningPath, {
    authoritative: (intent) => assessContents(intent, existingContents),
    conflictOnModify: (intent) => {
      const assessment = assessContents(intent, existingContents);

      const matchesPrevious =
        intent.previousContents !== undefined &&
        existingContents === withoutByteOrderMark(intent.previousContents);

      return assessment.classification === "modify" && !matchesPrevious
        ? createPathAssessment({
            classification: "conflict",
            conflicts: [
              planConflict.completeFile(intent.path, intent.contributors),
            ],
          })
        : assessment;
    },
    packageJson: (intent) => assessPackageJson(intent, existingContents),
    tsComposition: (intent) =>
      assessTypeScriptTarget({
        intent,
        missingTargetConflicts: (contents) =>
          collectMissingCompositionConflicts(intent, contents),
        existingContents,
      }),
    jsxSlot: (intent) =>
      assessTypeScriptTarget({
        intent,
        missingTargetConflicts: (contents) =>
          collectMissingJsxSlotConflicts(intent, contents),
        existingContents,
      }),
  });
});

/**
 * Classifies an existing composed file as unchanged when composing it would
 * reproduce its contents, so Plan reports only writes Apply would make. A
 * composition that fails stays modify, and Apply reports the failure.
 *
 * @internal
 */
export const settleComposedOutcomes = (
  outcomes: ReadonlyArray<PlanOutcome>,
  existingFiles: ReadonlyMap<string, string>,
) =>
  Effect.forEach(outcomes, (outcome) => {
    const existing = existingFiles.get(outcome.path);

    if (
      !Predicate.isTagged(outcome, "composed") ||
      outcome.classification !== "modify" ||
      existing === undefined
    ) {
      return Effect.succeed(outcome);
    }

    // Apply composes a modified file onto its current contents, as here.
    return Composition.compose(outcome.path, existing, outcome.operations).pipe(
      Effect.map((composed): PlanOutcome =>
        composed === existing
          ? { ...outcome, classification: "unchanged" }
          : outcome,
      ),
      Effect.orElseSucceed(() => outcome),
    );
  });

/** @internal */
export const collectAncestorPaths = (
  path: RepositoryPath,
): ReadonlyArray<RepositoryPath> => {
  const parts = path.split("/");

  return parts
    .slice(0, -1)
    .map((_, index) =>
      RepositoryPath.make(parts.slice(0, index + 1).join("/")),
    );
};

const createPathAssessment = ({
  classification,
  conflicts = [],
}: {
  classification: PlanEntryClassification;
  conflicts?: ReadonlyArray<PlanConflict>;
}): PathAssessment => ({
  classification,
  conflicts: [...conflicts],
});

const assessContents = (
  { contents }: { contents: string },
  existingContents: string | undefined,
) => {
  if (existingContents === undefined) {
    return createPathAssessment({ classification: "create" });
  }

  // Catalog templates keep their byte order mark, while existing contents arrive without one.
  if (existingContents === withoutByteOrderMark(contents)) {
    return createPathAssessment({ classification: "unchanged" });
  }

  return createPathAssessment({ classification: "modify" });
};

/**
 * Detects conflicts when the existing package.json has conflicting entries.
 * A seeded path is unchanged only when the existing file also matches its seed.
 */
const assessPackageJson = (
  intent: PlanningIntentPackageJsonPath,
  existingContents: string | undefined,
): PathAssessment => {
  if (existingContents === undefined) {
    return createPathAssessment({ classification: "create" });
  }

  const packageJson = readPackageManifest(existingContents);

  if (packageJson === undefined) {
    return createPathAssessment({
      classification: "conflict",
      conflicts: collectInvalidPackageJsonConflicts(intent),
    });
  }

  const { conflicts, hasChanges } = assessPackageJsonEntries({
    packageJson,
    intent,
  });

  if (conflicts.length > 0) {
    return createPathAssessment({
      classification: "conflict",
      conflicts,
    });
  }

  const matchesSeed =
    intent.seed === undefined || existingContents === intent.seed;

  return createPathAssessment({
    classification: matchesSeed && !hasChanges ? "unchanged" : "modify",
  });
};

/**
 * Compositions target an existing file unless a seed creates it. Apply
 * validates the concrete TypeScript composition target with ts-morph.
 */
const assessTypeScriptTarget = ({
  intent,
  missingTargetConflicts,
  existingContents,
}: {
  intent: { path: RepositoryPath; seed: string | undefined };
  missingTargetConflicts: (
    contents: string | undefined,
  ) => ReadonlyArray<PlanConflict>;
  existingContents: string | undefined;
}): PathAssessment => {
  if (existingContents === undefined && intent.seed !== undefined) {
    return createPathAssessment({ classification: "create" });
  }

  // An existing file wins over the seed, so its anchors decide whether Apply can compose.
  const conflicts = missingTargetConflicts(existingContents);

  return conflicts.length > 0
    ? createPathAssessment({ classification: "conflict", conflicts })
    : createPathAssessment({ classification: "modify" });
};

const sameCompositionCall = (
  a: { targetVariable: string; functionName: string },
  b: { targetVariable: string; functionName: string },
) => a.targetVariable === b.targetVariable && a.functionName === b.functionName;

const collectMissingCompositionConflicts = (
  intent: PlanningIntentTsCompositionPath,
  contents: string | undefined,
) => {
  const entries = [...intent.compositions, ...intent.objectFields];

  const missing =
    contents === undefined
      ? entries
      : findMissingCompositionTargets(contents, entries);

  // Several anchors can be missing from the same call; Plan reports one conflict per call.
  return Arr.dedupeWith(missing, sameCompositionCall).map((target) =>
    planConflict.compositionTargetNotFound(
      intent.path,
      target.targetVariable,
      target.functionName,
      sortedContributors(
        missing
          .filter((entry) => sameCompositionCall(entry, target))
          .flatMap(({ contributors }) => contributors),
      ),
    ),
  );
};

// Modules that fill one slot share its anchor, so a missing slot is one conflict naming each of them.
const collectMissingJsxSlotConflicts = (
  {
    path,
    jsxSlots,
  }: { path: RepositoryPath; jsxSlots: ReadonlyArray<PlanningIntentJsxSlot> },
  contents: string | undefined,
) => {
  const sourceFile =
    contents === undefined ? undefined : makeJsxSourceFile(contents);

  return Object.entries(Arr.groupBy(jsxSlots, ({ slotId }) => slotId)).flatMap(
    ([slotId, slots]) =>
      sourceFile !== undefined &&
      findJsxSlotMarker(sourceFile, slotId) !== undefined
        ? []
        : [
            planConflict.jsxSlotTargetNotFound(
              path,
              slotId,
              sortedContributors(
                slots.flatMap(({ contributors }) => contributors),
              ),
            ),
          ],
  );
};

// Package declarations can be URLs with credentials. Only expose version-like
// declarations from existing manifests in Plan diagnostics.
const versionDeclaration =
  /^(?:[vV]?[0-9xX*]|[~^<>=])[a-zA-Z0-9.*~^<>=+| \t-]*$/u;

const planConflict = {
  completeFile: (
    path: RepositoryPath,
    contributors: ReadonlyArray<Contributor>,
    reason?: string,
  ) => {
    const fields = { path, contributors };

    return PlanConflict.cases.completeFile.make(
      reason ? { ...fields, reason } : fields,
    );
  },
  exports: (
    path: RepositoryPath,
    {
      name,
      contributors,
    }: { name: string; contributors: ReadonlyArray<Contributor> },
  ) => PlanConflict.cases.exports.make({ path, name, contributors }),
  scripts: (
    path: RepositoryPath,
    {
      name,
      contributors,
    }: { name: string; contributors: ReadonlyArray<Contributor> },
  ) => PlanConflict.cases.scripts.make({ path, name, contributors }),
  dependencies: (
    path: RepositoryPath,
    dep: PlanningIntentPackageJsonDependency,
    currentVersion?: string,
  ) =>
    PlanConflict.cases.dependencies.make({
      path,
      section: dep.section,
      name: dep.name,
      contributors: dep.contributors,
      requiredVersion: dep.value,
      // oxlint-disable-next-line anti-slop/no-conditional-empty-object-spread -- Omit the current version when it cannot be shown as a valid declaration.
      ...(currentVersion !== undefined &&
      versionDeclaration.test(currentVersion)
        ? { currentVersion }
        : {}),
    }),
  compositionTargetNotFound: (
    path: RepositoryPath,
    targetVariable: string,
    functionName: string,
    contributors: ReadonlyArray<Contributor>,
  ) =>
    PlanConflict.cases.compositionTargetNotFound.make({
      path,
      targetVariable,
      functionName,
      contributors,
    }),
  jsxSlotTargetNotFound: (
    path: RepositoryPath,
    slotId: string,
    contributors: ReadonlyArray<Contributor>,
  ) =>
    PlanConflict.cases.jsxSlotTargetNotFound.make({
      path,
      slotId,
      contributors,
    }),
};

const collectInvalidPackageJsonConflicts = (
  intent: PlanningIntentPackageJsonPath,
) => {
  const {
    path,
    exports: requiredExports,
    dependencies: requiredDependencies,
    scripts: requiredScripts,
  } = intent;

  return [
    ...requiredExports.map((e) => planConflict.exports(path, e)),
    ...requiredDependencies.map((d) => planConflict.dependencies(path, d)),
    ...requiredScripts.map((s) => planConflict.scripts(path, s)),
  ];
};

const assessPackageJsonEntries = ({
  packageJson,
  intent,
}: {
  packageJson: PackageManifest;
  intent: PlanningIntentPackageJsonPath;
}): ManifestEntriesAssessment => {
  const { path } = intent;

  const dependenciesBySection = Arr.groupBy(
    intent.dependencies,
    (plannedDependency) => plannedDependency.section,
  );

  const exportAssessment = assessManifestEntries(
    packageJson.exports,
    intent.exports,
    (plannedExport) => planConflict.exports(path, plannedExport),
    { allowNull: true },
  );

  const dependencyAssessments = DEPENDENCY_SECTIONS.flatMap((section) => {
    const sectionDependencies = dependenciesBySection[section];

    return sectionDependencies === undefined
      ? []
      : [
          assessManifestEntries(
            packageJson[section],
            sectionDependencies,
            (plannedDependency, currentVersion) =>
              planConflict.dependencies(
                path,
                plannedDependency,
                currentVersion,
              ),
          ),
        ];
  });

  const scriptAssessment = assessManifestEntries(
    packageJson.scripts,
    intent.scripts,
    (script) => planConflict.scripts(path, script),
    { previousValue: (script) => previousGeneratedScript(path, script) },
  );

  return {
    conflicts: [
      ...exportAssessment.conflicts,
      ...dependencyAssessments.flatMap((assessment) => assessment.conflicts),
      ...scriptAssessment.conflicts,
    ],
    hasChanges:
      exportAssessment.hasChanges ||
      dependencyAssessments.some((assessment) => assessment.hasChanges) ||
      scriptAssessment.hasChanges,
  };
};

const assessManifestEntries = <Entry extends { name: string; value: string }>(
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- Validate an existing manifest section here so malformed values receive the right conflict.
  existingValue: unknown,
  requiredEntries: ReadonlyArray<Entry>,
  toConflict: (entry: Entry, existingEntry?: string) => PlanConflict,
  options?: {
    readonly allowNull?: true;
    readonly previousValue?: (entry: Entry) => string | undefined;
  },
): ManifestEntriesAssessment => {
  if (
    existingValue !== undefined &&
    (!Predicate.isReadonlyObject(existingValue) ||
      Object.values(existingValue).some(
        (entry) =>
          !Predicate.isString(entry) && !(options?.allowNull && entry === null),
      ))
  ) {
    return {
      conflicts: requiredEntries.map((entry) => toConflict(entry)),
      hasChanges: false,
    };
  }

  const existingEntries = existingValue ?? {};

  // Read own keys only, so an entry named after an Object.prototype member
  // such as `__proto__` counts as absent.
  const existingEntryOf = (entry: Entry) =>
    Object.hasOwn(existingEntries, entry.name)
      ? existingEntries[entry.name]
      : undefined;

  const changes = requiredEntries.filter(
    (entry) => existingEntryOf(entry) !== entry.value,
  );

  const conflicts = changes.flatMap((entry) => {
    const existingEntry = existingEntryOf(entry);

    return existingEntry === undefined ||
      existingEntry === options?.previousValue?.(entry)
      ? []
      : [
          toConflict(
            entry,
            Predicate.isString(existingEntry) ? existingEntry : undefined,
          ),
        ];
  });

  return {
    conflicts,
    hasChanges: changes.length > 0,
  };
};

const isFlatStringRecord = (value: unknown): value is Record<string, string> =>
  Predicate.isReadonlyObject(value) &&
  Object.values(value).every(Predicate.isString);

const getExistingFileContents = (
  path: RepositoryPath,
  snapshotPath: RepositoryEntry | undefined,
) =>
  snapshotPath === undefined
    ? Effect.undefined
    : Match.valueTags(snapshotPath, {
        missing: () => Effect.undefined,
        file: ({ contents }) => Effect.succeed(contents),
        directory: () =>
          Effect.fail(
            new PlanError({
              message: `Expected ${path} to be a file.`,
            }),
          ),
      });
