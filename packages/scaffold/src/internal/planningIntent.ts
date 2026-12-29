import { readMarkdownIndexSeed } from "@repo/catalog/Protocol";
import {
  Contribution,
  MarkdownSection,
  RequiredCall,
} from "@repo/domain/Catalog";
import {
  CompositionOperation,
  Contributor,
  PlanError,
  RepositoryPath,
  sortedContributors,
} from "@repo/domain/Plan";
import {
  Array as Arr,
  Effect,
  Equivalence,
  Option,
  Order,
  Schema,
} from "effect";
import type { NormalizedContributions } from "./contributionResolver";
import { guideSeed, sectionHeading } from "./markdownComposition";
import { PlanningIntentImport, PlanningIntentPath } from "./planAssessment";

const PlanningIntentAuthoritativeEntry = Schema.TaggedStruct("authoritative", {
  path: RepositoryPath,
  contributor: Contributor,
  contents: Schema.String,
  conflictOnModify: Schema.Boolean,
  previousContents: Schema.optional(Schema.String),
  existingOnly: Schema.Boolean,
  createOnly: Schema.Boolean,
});

type PlanningIntentAuthoritativeEntry =
  typeof PlanningIntentAuthoritativeEntry.Type;

const PlanningIntentMarkdownSection = Schema.TaggedStruct("markdownSection", {
  path: RepositoryPath,
  contributor: Contributor,
  section: MarkdownSection,
});

const PlanningIntentEnvEntry = Schema.TaggedStruct("envExample", {
  path: RepositoryPath,
  contributor: Contributor,
  operation: CompositionOperation.cases["env-example"],
});

const PlanningIntentMarkdownIndex = Schema.TaggedStruct("markdownIndex", {
  path: RepositoryPath,
  contributor: Contributor,
  index: Contribution.cases["markdown-index"],
});

const indexedPath = (index: RepositoryPath, guide: string) =>
  RepositoryPath.make(index.slice(0, index.lastIndexOf("/") + 1) + guide);

const PlanningIntentPackageJsonEntry = Schema.TaggedStruct("packageJsonEntry", {
  path: RepositoryPath,
  contributor: Contributor,
  field: Schema.Literals([
    "exports",
    "dependencies",
    "devDependencies",
    "scripts",
  ]),
  name: Schema.String,
  value: Schema.String,
});

type PlanningIntentPackageJsonEntry =
  typeof PlanningIntentPackageJsonEntry.Type;

const PlanningIntentEffectUnstableApisEntry = Schema.TaggedStruct(
  "effectUnstableApis",
  {
    path: RepositoryPath,
    contributor: Contributor,
    modules: Schema.Array(Schema.NonEmptyString),
  },
);

const PlanningIntentTsCallArgEntry = Schema.TaggedStruct("tsCallArg", {
  path: RepositoryPath,
  contributor: Contributor,
  targetVariable: Schema.String,
  functionName: Schema.String,
  requiredCall: Schema.optional(RequiredCall),
  afterArgument: Schema.optional(Schema.String),
  allowFollowingArguments: Schema.optional(Schema.Literal(true)),
  argument: Schema.String,
  import: PlanningIntentImport,
});

type PlanningIntentTsCallArgEntry = typeof PlanningIntentTsCallArgEntry.Type;

const PlanningIntentTsObjectFieldEntry = Schema.TaggedStruct("tsObjectField", {
  path: RepositoryPath,
  contributor: Contributor,
  targetVariable: Schema.String,
  functionName: Schema.String,
  field: Schema.String,
  value: Schema.String,
  import: Schema.Union([PlanningIntentImport, Schema.Undefined]),
});

type PlanningIntentTsObjectFieldEntry =
  typeof PlanningIntentTsObjectFieldEntry.Type;

const PlanningIntentJsxSlotEntry = Schema.TaggedStruct("jsxSlot", {
  path: RepositoryPath,
  contributor: Contributor,
  slotId: Schema.String,
  content: Schema.String,
  import: Schema.Union([PlanningIntentImport, Schema.Undefined]),
});

type PlanningIntentJsxSlotEntry = typeof PlanningIntentJsxSlotEntry.Type;

const PlanningIntentEntry = Schema.Union([
  PlanningIntentAuthoritativeEntry,
  PlanningIntentEnvEntry,
  PlanningIntentMarkdownIndex,
  PlanningIntentMarkdownSection,
  PlanningIntentPackageJsonEntry,
  PlanningIntentEffectUnstableApisEntry,
  PlanningIntentTsCallArgEntry,
  PlanningIntentTsObjectFieldEntry,
  PlanningIntentJsxSlotEntry,
]).pipe(Schema.toTaggedUnion("_tag"));

type PlanningIntentEntry = typeof PlanningIntentEntry.Type;

const toPlanningIntentEntry = (
  contribution: Contribution,
  path: RepositoryPath,
  contributor: Contributor,
): PlanningIntentEntry =>
  Contribution.match(contribution, {
    "env-example": (entry) => {
      const { name, value, comment, commented } = entry;
      const fields = { name, value, comment, commented };

      return PlanningIntentEntry.cases.envExample.make({
        path,
        contributor,
        operation: CompositionOperation.cases["env-example"].make(
          entry.group === undefined
            ? fields
            : { ...fields, group: entry.group },
        ),
      });
    },
    "markdown-index": (index) =>
      PlanningIntentEntry.cases.markdownIndex.make({
        path,
        contributor,
        index,
      }),
    "markdown-section": ({ title, sectionId, contents }) =>
      PlanningIntentEntry.cases.markdownSection.make({
        path,
        contributor,
        section: { title, sectionId, contents },
      }),
    file: (c) =>
      PlanningIntentEntry.cases.authoritative.make({
        path,
        contributor,
        contents: c.contents,
        conflictOnModify:
          (c.conflictOnModify ?? false) || c.previousContents !== undefined,
        previousContents: c.previousContents,
        existingOnly: c.existingOnly ?? false,
        createOnly: c.createOnly ?? false,
      }),
    "pkg-json-entry": (c) =>
      PlanningIntentEntry.cases.packageJsonEntry.make({
        path,
        contributor,
        field: c.field,
        name: c.name,
        value: c.value,
      }),
    "tsconfig-effect-unstable-apis": (c) =>
      PlanningIntentEntry.cases.effectUnstableApis.make({
        path,
        contributor,
        modules: c.modules,
      }),
    "ts-call-arg": (c) =>
      PlanningIntentEntry.cases.tsCallArg.make({
        path,
        contributor,
        targetVariable: c.targetVariable,
        functionName: c.functionName,
        argument: c.argument,
        requiredCall: c.requiredCall,
        afterArgument: c.afterArgument,
        allowFollowingArguments: c.allowFollowingArguments,
        import: {
          moduleSpecifier: c.import.moduleSpecifier,
          namedImports: c.import.namedImports,
          defaultImport: c.import.defaultImport,
          namespaceImport: c.import.namespaceImport,
        },
      }),
    "ts-object-field": (c) =>
      PlanningIntentEntry.cases.tsObjectField.make({
        path,
        contributor,
        targetVariable: c.targetVariable,
        functionName: c.functionName,
        field: c.field,
        value: c.value,
        import: c.import
          ? {
              moduleSpecifier: c.import.moduleSpecifier,
              namedImports: c.import.namedImports,
              defaultImport: c.import.defaultImport,
              namespaceImport: c.import.namespaceImport,
            }
          : undefined,
      }),
    "jsx-slot": (c) =>
      PlanningIntentEntry.cases.jsxSlot.make({
        path,
        contributor,
        slotId: c.slotId,
        content: c.content,
        import: c.import
          ? {
              moduleSpecifier: c.import.moduleSpecifier,
              namedImports: c.import.namedImports,
              defaultImport: c.import.defaultImport,
              namespaceImport: c.import.namespaceImport,
            }
          : undefined,
      }),
  });

type PlanningIntentEntryGroups = {
  authoritative: ReadonlyArray<PlanningIntentAuthoritativeEntry>;
  markdownSections: ReadonlyArray<typeof PlanningIntentMarkdownSection.Type>;
  packageJson: ReadonlyArray<PlanningIntentPackageJsonEntry>;
  effectUnstableApis: ReadonlyArray<
    typeof PlanningIntentEffectUnstableApisEntry.Type
  >;
  tsCallArg: ReadonlyArray<PlanningIntentTsCallArgEntry>;
  tsObjectField: ReadonlyArray<PlanningIntentTsObjectFieldEntry>;
  jsxSlot: ReadonlyArray<PlanningIntentJsxSlotEntry>;
};

type PathEntries = {
  path: RepositoryPath;
  groups: PlanningIntentEntryGroups;
};

const groupPlanningIntentEntries = (
  entries: ReadonlyArray<PlanningIntentEntry>,
): PlanningIntentEntryGroups => ({
  authoritative: entries.filter(PlanningIntentEntry.guards.authoritative),
  markdownSections: entries.filter(PlanningIntentEntry.guards.markdownSection),
  packageJson: entries.filter(PlanningIntentEntry.guards.packageJsonEntry),
  effectUnstableApis: entries.filter(
    PlanningIntentEntry.guards.effectUnstableApis,
  ),
  tsCallArg: entries.filter(PlanningIntentEntry.guards.tsCallArg),
  tsObjectField: entries.filter(PlanningIntentEntry.guards.tsObjectField),
  jsxSlot: entries.filter(PlanningIntentEntry.guards.jsxSlot),
});

type PlanningIntentFamily =
  | "authoritative"
  | "envExample"
  | "markdownIndex"
  | "markdownSections"
  | "packageJson"
  | "effectUnstableApis"
  | "tsCallArg"
  | "jsxSlot";

type CompositePlanningIntentFamily =
  | "authoritativePackageJson"
  | "authoritativeEffectUnstableApis"
  | "authoritativeTsCallArg"
  | "authoritativeJsxSlot";

const COMPOSITE_FAMILIES: ReadonlyArray<{
  pair: [PlanningIntentFamily, PlanningIntentFamily];
  result: CompositePlanningIntentFamily;
}> = [
  {
    pair: ["authoritative", "packageJson"],
    result: "authoritativePackageJson",
  },
  { pair: ["authoritative", "tsCallArg"], result: "authoritativeTsCallArg" },
  { pair: ["authoritative", "jsxSlot"], result: "authoritativeJsxSlot" },
  {
    pair: ["authoritative", "effectUnstableApis"],
    result: "authoritativeEffectUnstableApis",
  },
];

const FAMILY_OF_ENTRY = {
  authoritative: "authoritative",
  envExample: "envExample",
  markdownIndex: "markdownIndex",
  markdownSection: "markdownSections",
  packageJsonEntry: "packageJson",
  effectUnstableApis: "effectUnstableApis",
  tsCallArg: "tsCallArg",
  tsObjectField: "tsCallArg",
  jsxSlot: "jsxSlot",
} satisfies Record<PlanningIntentEntry["_tag"], PlanningIntentFamily>;

const derivePlanningIntentFamily = Effect.fnUntraced(function* (
  entries: ReadonlyArray<PlanningIntentEntry>,
  path: string,
): Effect.fn.Return<
  PlanningIntentFamily | CompositePlanningIntentFamily,
  PlanError
> {
  const families = new Set(entries.map((entry) => FAMILY_OF_ENTRY[entry._tag]));
  const [family] = families;

  if (families.size === 1 && family !== undefined) {
    return family;
  }

  if (families.size === 2) {
    const match = COMPOSITE_FAMILIES.find(
      ({ pair }) => families.has(pair[0]) && families.has(pair[1]),
    );

    if (match) {
      return match.result;
    }
  }

  return yield* new PlanError({
    message: `Conflicting planning intents for ${path}.`,
  });
});

const requireSingleValue = Effect.fnUntraced(function* <Value>(
  values: ReadonlyArray<Value>,
  errorMessage: string,
) {
  const first = Arr.head(values);

  if (Option.isNone(first) || !values.every((value) => value === first.value)) {
    return yield* new PlanError({ message: errorMessage });
  }

  return first.value;
});

const SamePackageJsonKey = Equivalence.make<PlanningIntentPackageJsonEntry>(
  (self, that) => self.field === that.field && self.name === that.name,
);

// Keeps the first entry for each key with every contributor of that key, and
// fails when entries with one key disagree on their value.
const collectUniqueEntries = Effect.fnUntraced(function* <
  Entry extends PlanningIntentPackageJsonEntry,
>(entries: ReadonlyArray<Entry>, errorMessage: string) {
  const firsts = Arr.dedupeWith(entries, SamePackageJsonKey);

  const disagrees = entries.some((entry) =>
    firsts.some(
      (first) =>
        SamePackageJsonKey(first, entry) && first.value !== entry.value,
    ),
  );

  if (disagrees) return yield* new PlanError({ message: errorMessage });

  return firsts.map((first) => ({
    ...first,
    contributors: sortedContributors(
      entries.flatMap((entry) =>
        SamePackageJsonKey(first, entry) ? [entry.contributor] : [],
      ),
    ),
  }));
});

const resolveContents = ({ path, groups }: PathEntries) =>
  requireSingleValue(
    groups.authoritative.map((entry) => entry.contents),
    `Conflicting authoritative file outcomes for ${path}.`,
  );

type KnownMarkdownSections = NormalizedContributions["knownMarkdownSections"];

const markdownPath = Effect.fnUntraced(function* (
  { path, groups }: PathEntries,
  knownSections: KnownMarkdownSections,
) {
  const entries = groups.markdownSections;

  const title = yield* requireSingleValue(
    entries.map(({ section }) => section.title),
    `Conflicting Markdown guide titles for ${path}.`,
  );

  if (!path.endsWith(".md")) {
    return yield* new PlanError({
      message: `Expected a Markdown (.md) path for guide ${path}.`,
    });
  }

  const grouped = Map.groupBy(entries, ({ section }) => section.sectionId);

  const sections = yield* Effect.forEach(
    [...grouped].sort(([a], [b]) => Order.String(a, b)),
    Effect.fnUntraced(function* ([id, [first, ...rest]]) {
      if (
        !first ||
        rest.some(({ section }) => section.contents !== first.section.contents)
      ) {
        return yield* new PlanError({
          message: `Conflicting Markdown section ${id} for ${path}.`,
        });
      }

      const heading = sectionHeading(first.section.contents);

      if (heading === undefined) {
        return yield* new PlanError({
          message: `Markdown section ${id} for ${path} must start with one top-level ## heading and contain complete Markdown blocks.`,
        });
      }

      return { sectionId: id, heading, contents: first.section.contents };
    }),
  );

  const known = knownSections.flatMap((section) => {
    const heading =
      section.title === title ? sectionHeading(section.contents) : undefined;

    return heading === undefined
      ? []
      : [{ heading, sectionId: section.sectionId }];
  });

  const headings = new Map<string, string>();

  for (const { heading, sectionId } of [...sections, ...known]) {
    const existing = headings.get(heading);

    if (existing !== undefined && existing !== sectionId)
      return yield* new PlanError({
        message: `Markdown sections ${existing} and ${sectionId} use the same heading "## ${heading}" in ${path}.`,
      });

    headings.set(heading, sectionId);
  }

  return PlanningIntentPath.cases.editableText.make({
    path,
    seed: guideSeed(title),
    operations: [
      CompositionOperation.cases["markdown-section"].make({
        title,
        headings: [...headings]
          .sort(([a], [b]) => Order.String(a, b))
          .map(([heading, sectionId]) => ({ heading, sectionId })),
        sections,
      }),
    ],
    contributors: sortedContributors(
      entries.map(({ contributor }) => contributor),
    ),
  });
});

const packageJsonPath = Effect.fnUntraced(function* (
  { path, groups }: PathEntries,
  seed: string | undefined,
) {
  const exportEntries = groups.packageJson.filter(
    (e): e is PlanningIntentPackageJsonEntry & { field: "exports" } =>
      e.field === "exports",
  );

  const depEntries = groups.packageJson.filter(
    (
      e,
    ): e is PlanningIntentPackageJsonEntry & {
      field: "dependencies" | "devDependencies";
    } => e.field === "dependencies" || e.field === "devDependencies",
  );

  const scriptEntries = groups.packageJson.filter(
    (e): e is PlanningIntentPackageJsonEntry & { field: "scripts" } =>
      e.field === "scripts",
  );

  const exports = yield* collectUniqueEntries(
    exportEntries,
    `Conflicting package.json export outcomes for ${path}.`,
  );

  const dependencies = yield* collectUniqueEntries(
    depEntries,
    `Conflicting package.json dependency outcomes for ${path}.`,
  );

  const scripts = yield* collectUniqueEntries(
    scriptEntries,
    `Conflicting package.json script outcomes for ${path}.`,
  );

  return PlanningIntentPath.cases.packageJson.make({
    path,
    seed,
    exports: exports.map(({ name, value, contributors }) => ({
      name,
      value,
      contributors,
    })),
    dependencies: dependencies.map(({ field, name, value, contributors }) => ({
      section: field,
      name,
      value,
      contributors,
    })),
    scripts: scripts.map(({ name, value, contributors }) => ({
      name,
      value,
      contributors,
    })),
  });
});

const tsCompositionPath = (
  { path, groups }: PathEntries,
  seed: string | undefined,
) =>
  PlanningIntentPath.cases.tsComposition.make({
    path,
    seed,
    compositions: groups.tsCallArg.map((entry) => ({
      targetVariable: entry.targetVariable,
      functionName: entry.functionName,
      argument: entry.argument,
      requiredCall: entry.requiredCall,
      afterArgument: entry.afterArgument,
      allowFollowingArguments: entry.allowFollowingArguments,
      import: entry.import,
      contributors: [entry.contributor],
    })),
    objectFields: groups.tsObjectField.map((entry) => ({
      targetVariable: entry.targetVariable,
      functionName: entry.functionName,
      field: entry.field,
      value: entry.value,
      import: entry.import,
      contributors: [entry.contributor],
    })),
  });

const jsxSlotPath = ({ path, groups }: PathEntries, seed: string | undefined) =>
  PlanningIntentPath.cases.jsxSlot.make({
    path,
    seed,
    jsxSlots: groups.jsxSlot.map((entry) => ({
      slotId: entry.slotId,
      content: entry.content,
      import: entry.import,
      contributors: [entry.contributor],
    })),
  });

const markdownIndexPath = Effect.fnUntraced(function* (
  entries: Arr.NonEmptyReadonlyArray<PlanningIntentEntry>,
  installedPaths: ReadonlySet<string>,
) {
  const first = entries[0];
  const { path } = first;

  if (!PlanningIntentEntry.guards.markdownIndex(first) || entries.length !== 1)
    return yield* new PlanError({
      message: `Expected a single Markdown index definition for ${path}.`,
    });

  const { index, contributor } = first;

  const seed = readMarkdownIndexSeed(index.contents);

  if (!path.endsWith(".md") || seed === undefined)
    return yield* new PlanError({
      message: `Expected a Markdown (.md) index with a unique final ## heading in ${path}.`,
    });

  const ids = index.guides.map((guide) => guide.sectionId);
  const paths = index.guides.map((guide) => indexedPath(path, guide.path));

  if (
    paths.includes(path) ||
    new Set(ids).size !== ids.length ||
    new Set(paths).size !== paths.length
  )
    return yield* new PlanError({
      message: `Markdown index ${path} must reference distinct guides other than itself.`,
    });

  return PlanningIntentPath.cases.editableText.make({
    path,
    seed: seed.contents,
    contributors: [contributor],
    operations: [
      CompositionOperation.cases["markdown-index"].make({
        heading: seed.heading,
        guides: index.guides.map((guide) => ({
          ...guide,
          installed: installedPaths.has(indexedPath(path, guide.path)),
        })),
      }),
    ],
  });
});

const derivePlanningIntentPath = Effect.fnUntraced(function* (
  entries: Arr.NonEmptyReadonlyArray<PlanningIntentEntry>,
  installedPaths: ReadonlySet<string>,
  knownSections: KnownMarkdownSections,
): Effect.fn.Return<PlanningIntentPath, PlanError> {
  const { path } = entries[0];
  const family = yield* derivePlanningIntentFamily(entries, path);
  const pathEntries = { path, groups: groupPlanningIntentEntries(entries) };

  switch (family) {
    case "envExample": {
      const grouped = Map.groupBy(
        entries.filter(PlanningIntentEntry.guards.envExample),
        ({ operation }) => operation.name,
      );

      const operations = yield* Effect.forEach(
        [...grouped.keys()].sort(Order.String),
        Effect.fnUntraced(function* (name) {
          const matching = grouped.get(name) ?? [];

          const first =
            matching.find(({ operation }) => operation.group !== undefined) ??
            matching[0];

          if (
            !first ||
            matching.some(
              ({ operation }) =>
                operation.value !== first.operation.value ||
                operation.commented !== first.operation.commented ||
                (operation.group !== undefined &&
                  operation.group !== first.operation.group),
            )
          )
            return yield* new PlanError({
              message: `Conflicting environment examples for ${name} in ${path}.`,
            });

          return first.operation;
        }),
      );

      return PlanningIntentPath.cases.editableText.make({
        path,
        seed: "",
        operations,
        contributors: sortedContributors(
          entries.map(({ contributor }) => contributor),
        ),
      });
    }

    case "markdownIndex":
      return yield* markdownIndexPath(entries, installedPaths);
    case "markdownSections":
      return yield* markdownPath(pathEntries, knownSections);
    case "authoritative": {
      const contents = yield* resolveContents(pathEntries);

      const protectedFiles = pathEntries.groups.authoritative.filter(
        (entry) => entry.conflictOnModify,
      );

      const [first] = protectedFiles;

      if (first === undefined)
        return PlanningIntentPath.cases.authoritative.make({ path, contents });

      return PlanningIntentPath.cases.conflictOnModify.make({
        path,
        contents,
        previousContents: protectedFiles.every(
          (entry) => entry.previousContents === first.previousContents,
        )
          ? first.previousContents
          : undefined,
        contributors: sortedContributors(
          pathEntries.groups.authoritative.map(
            ({ contributor }) => contributor,
          ),
        ),
      });
    }

    case "packageJson":
      return yield* packageJsonPath(pathEntries, undefined);
    case "effectUnstableApis":
    case "authoritativeEffectUnstableApis":
      return PlanningIntentPath.cases.effectUnstableApis.make({
        path,
        seed:
          family === "authoritativeEffectUnstableApis"
            ? yield* resolveContents(pathEntries)
            : undefined,
        modules: Arr.dedupe(
          pathEntries.groups.effectUnstableApis.flatMap(
            (entry) => entry.modules,
          ),
        ).sort(Order.String),
      });
    case "tsCallArg":
      return tsCompositionPath(pathEntries, undefined);
    case "jsxSlot":
      return jsxSlotPath(pathEntries, undefined);
    case "authoritativePackageJson":
      return yield* packageJsonPath(
        pathEntries,
        yield* resolveContents(pathEntries),
      );
    case "authoritativeTsCallArg":
      return tsCompositionPath(
        pathEntries,
        yield* resolveContents(pathEntries),
      );
    case "authoritativeJsxSlot":
      return jsxSlotPath(pathEntries, yield* resolveContents(pathEntries));
  }
});

/**
 * Guide files whose presence affects an index, including guides outside this selection.
 *
 * @internal
 */
export const indexGuidePaths = (
  entry: PlanningIntentEntry,
): ReadonlyArray<RepositoryPath> =>
  PlanningIntentEntry.guards.markdownIndex(entry)
    ? entry.index.guides.map((guide) => indexedPath(entry.path, guide.path))
    : [];

/** @internal */
export const collectEntries = Effect.fnUntraced(function* (
  normalizedContributions: NormalizedContributions,
): Effect.fn.Return<ReadonlyArray<PlanningIntentEntry>, PlanError> {
  const contributions = [
    ...normalizedContributions.targets.map(({ targetKey, contributions }) =>
      contributions.map((contribution) => ({
        contribution,
        contributor: { targetKey },
      })),
    ),
    ...normalizedContributions.modules.map(
      ({ targetKey, moduleId, contributions }) =>
        contributions.map((contribution) => ({
          contribution,
          contributor: { targetKey, moduleId },
        })),
    ),
  ].flat();

  return yield* Effect.forEach(
    contributions,
    ({ contribution, contributor }) => {
      if (
        Contribution.guards["env-example"](contribution) &&
        contribution.path.split("/").at(-1) !== ".env.example"
      )
        return Effect.fail(
          new PlanError({
            message: `Environment examples must target .env.example: ${contribution.path}`,
          }),
        );

      return Schema.decodeEffect(RepositoryPath)(contribution.path).pipe(
        Effect.mapBoth({
          onSuccess: (path) =>
            toPlanningIntentEntry(contribution, path, contributor),
          onFailure: (cause) =>
            new PlanError({
              message: `Invalid contribution path ${contribution.path}`,
              cause,
            }),
        }),
      );
    },
  );
});

/** @internal */
export const compile = Effect.fnUntraced(function* (
  entries: ReadonlyArray<PlanningIntentEntry>,
  missingPaths: ReadonlySet<RepositoryPath>,
  existingFiles: ReadonlyArray<RepositoryPath>,
  knownSections: KnownMarkdownSections,
): Effect.fn.Return<ReadonlyArray<PlanningIntentPath>, PlanError> {
  const fileOverrides = new Set(
    entries.flatMap((entry) =>
      PlanningIntentEntry.guards.authoritative(entry) &&
      !entry.createOnly &&
      !entry.existingOnly
        ? [entry.path]
        : [],
    ),
  );

  const byPath = Arr.groupBy(
    entries.filter((entry) => {
      if (!PlanningIntentEntry.guards.authoritative(entry)) return true;

      const isMissing = missingPaths.has(entry.path);

      if (entry.existingOnly && isMissing) return false;

      return !entry.createOnly || (isMissing && !fileOverrides.has(entry.path));
    }),
    (entry) => entry.path,
  );

  const paths = Object.keys(byPath).sort(Order.String);
  // Apply cannot write a file and a path beneath it, and case-insensitive
  // filesystems alias paths that differ only by case, so reject before Apply.
  const pathsByKey = new Map<string, string>();

  for (const path of paths) {
    if (!pathsByKey.has(path.toLowerCase())) {
      pathsByKey.set(path.toLowerCase(), path);
    }
  }

  for (const path of paths) {
    const segments = path.toLowerCase().split("/");

    const keys = [
      segments.join("/"),
      ...segments
        .slice(1)
        .map((_, depth) => segments.slice(0, depth + 1).join("/")),
    ];

    const other = keys
      .map((key) => pathsByKey.get(key))
      .find((candidate) => candidate !== undefined && candidate !== path);

    if (other !== undefined) {
      return yield* new PlanError({
        message: `Planned path ${other} overlaps planned path ${path} (same path ignoring case, or a parent folder).`,
      });
    }
  }

  // Unseeded edits can conflict on a missing file and be skipped during Apply.
  const createdPaths = Object.values(byPath).flatMap((group) =>
    missingPaths.has(group[0].path) &&
    group.some(
      PlanningIntentEntry.isAnyOf([
        "authoritative",
        "envExample",
        "markdownSection",
        "markdownIndex",
      ]),
    )
      ? [group[0].path]
      : [],
  );

  const installedPaths = new Set([...existingFiles, ...createdPaths]);
  const sectionsByPath = Map.groupBy(knownSections, ({ path }) => path);

  return yield* Effect.forEach(Object.values(byPath), (group) =>
    derivePlanningIntentPath(
      group,
      installedPaths,
      sectionsByPath.get(group[0].path) ?? [],
    ),
  );
});
