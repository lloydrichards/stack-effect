import { compose } from "@repo/catalog/Catalog";
import {
  hierarchicalNameCapabilities,
  dependencyRoleCapabilities,
  configurationCapabilities,
  contributionOptionCapabilities,
  templateCapabilities,
  definitionTemplateStrings,
  V1_INTERPRETER_CAPABILITIES,
  validateCapabilities,
} from "@repo/catalog/Protocol";
import {
  CatalogDocument,
  type CatalogIssue,
  type CatalogIssueSubject,
  catalogIssueKey,
  catalogIssueLabel,
  ModuleDefinition,
  TargetDefinition,
  OFFICIAL_CATALOG_ID,
} from "@repo/domain/Catalog";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Option,
  Path,
  Predicate,
  Schema,
} from "effect";
import type {
  BuildCatalogOptions,
  BuildCatalogResult,
  CatalogBuildIssue,
  DefinitionProvenance,
} from "../Build";
import type { CatalogInput, DefinitionGroup } from "../Define";
import { isTemplateRef, type TemplateRef } from "../Template";

/** One authored definition; `input` is unknown until the strict decode. */
type Entry = {
  readonly kind: "target" | "module";
  readonly subject: CatalogIssueSubject;
  readonly source: string;
  readonly input: unknown;
};

type TemplateField = {
  readonly entry: Entry;
  readonly entryIndex: number;
  readonly contribution: number;
  readonly field: string;
  readonly ref: TemplateRef;
};

type ResolvedTemplate = {
  readonly template: string;
  readonly text: string;
} & TemplateField;

type Decoded =
  | { readonly _tag: "target"; readonly target: typeof TargetDefinition.Type }
  | { readonly _tag: "module"; readonly module: typeof ModuleDefinition.Type };

const documentSubject: CatalogIssueSubject = { _tag: "document" };

const fail = (issues: ReadonlyArray<CatalogBuildIssue>) => Effect.fail(issues);

const failWhenAny = (issues: ReadonlyArray<CatalogBuildIssue>) =>
  issues.length ? fail(issues) : Effect.void;

/*
 * Untyped callers can pass malformed definitions. These guards only keep the
 * template scan from crashing; malformed values pass through unchanged so the
 * strict decode reports them against their source.
 */
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- Read source labels from author input before strict definition decoding.
const stringField = (input: unknown, key: string): string | undefined => {
  const value = Predicate.hasProperty(input, key) ? input[key] : undefined;

  return Predicate.isString(value) ? value : undefined;
};

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- Keep malformed author input available to the source-attributed decoder.
const definitionsOf = (definitions: unknown): ReadonlyArray<unknown> =>
  Array.isArray(definitions) ? definitions : [definitions];

const contributionsOf = (entry: Entry): ReadonlyArray<unknown> | undefined =>
  Predicate.hasProperty(entry.input, "contributions") &&
  Array.isArray(entry.input.contributions)
    ? entry.input.contributions
    : undefined;

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- Scan raw template contributions before strict definition decoding.
const fieldsOf = (contribution: unknown) =>
  Predicate.isObject(contribution) ? Object.entries(contribution) : [];

/** Strings authored inline in a definition, skipping template references. */
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- Scan raw template values before strict definition decoding.
const inlineStrings = (value: unknown): ReadonlyArray<string> =>
  Predicate.isString(value)
    ? [value]
    : isTemplateRef(value)
      ? []
      : Array.isArray(value)
        ? value.flatMap(inlineStrings)
        : Predicate.isObject(value)
          ? Object.values(value).flatMap(inlineStrings)
          : [];

const templateFieldKey = (
  entryIndex: number,
  contribution: number,
  field: string,
) => `${entryIndex}:${contribution}:${field}`;

const decodeUtf8 = (bytes: Uint8Array) =>
  Effect.try({
    try: () =>
      new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes),
    catch: () => "is not valid UTF-8",
  });

/**
 * Resolves file URLs and absolute paths, confined to the catalog root. Paths
 * are compared after resolving symlinks, so a link cannot reach outside root.
 */
const makeLocations = Effect.fn("Authoring.locations")(function* (
  root: URL | string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const toFilePath = (location: URL | string) =>
    Predicate.isString(location) && path.isAbsolute(location)
      ? Effect.succeed(path.resolve(location))
      : Effect.try({
          try: () => new URL(location),
          catch: () => "is not a file URL or absolute path",
        }).pipe(
          Effect.flatMap((url) =>
            path
              .fromFileUrl(url)
              .pipe(
                Effect.mapError(() => "is not a file URL or absolute path"),
              ),
          ),
        );

  /** The real path of a file, or of its parent when the file does not exist. */
  const realPathOf = (file: string) =>
    fs.realPath(file).pipe(
      Effect.catch(() =>
        fs.realPath(path.dirname(file)).pipe(
          Effect.map((directory) => path.join(directory, path.basename(file))),
          Effect.orElseSucceed(() => file),
        ),
      ),
    );

  const rootPath = yield* toFilePath(root).pipe(
    Effect.flatMap((file) =>
      fs
        .realPath(file)
        .pipe(Effect.mapError(() => "is not an existing directory")),
    ),
    Effect.catch((reason) =>
      fail([
        {
          subject: documentSubject,
          code: "invalid-options",
          message: `root ${String(root)} ${reason}`,
          sources: [],
        },
      ]),
    ),
  );

  /** A location as a root-relative POSIX path, failing outside the root. */
  const withinRoot = (location: URL | string) =>
    toFilePath(location).pipe(
      Effect.flatMap(realPathOf),
      Effect.flatMap((file) => {
        const relative = path.relative(rootPath, file);

        return relative === "" ||
          relative === ".." ||
          relative.startsWith(`..${path.sep}`) ||
          path.isAbsolute(relative)
          ? Effect.fail("is outside the catalog root")
          : Effect.succeed({
              file,
              display: relative.split(path.sep).join("/"),
            });
      }),
    );

  return { withinRoot };
});

type Locations = Effect.Success<ReturnType<typeof makeLocations>>;

const collectEntries = Effect.fn("Authoring.collectEntries")(function* (
  catalog: CatalogInput,
  locations: Locations,
) {
  const groups = [
    ...catalog.targets.map((group) => ["target", group] as const),
    ...catalog.modules.map((group) => ["module", group] as const),
  ] satisfies ReadonlyArray<
    readonly ["target" | "module", DefinitionGroup<unknown>]
  >;

  const [sources, invalid] = yield* Effect.partition(groups, ([, group]) =>
    locations.withinRoot(group.source).pipe(
      Effect.map(({ display }) => display),
      Effect.mapError((reason): CatalogBuildIssue => ({
        subject: documentSubject,
        code: "invalid-options",
        // oxlint-disable-next-line typescript/no-unnecessary-type-conversion -- The cleanup batch uses the normalized source string directly.
        message: `Definition source ${String(group.source)} ${reason}`,
        sources: [],
      })),
    ),
  );

  yield* failWhenAny(invalid);

  return groups.flatMap(([kind, group], index) => {
    // oxlint-disable-next-line typescript/no-unnecessary-type-conversion -- The cleanup batch uses the normalized source string directly.
    const source = sources[index] ?? String(group.source);

    return definitionsOf(group.definitions).map((input, position): Entry => {
      const label =
        stringField(input, kind === "target" ? "kind" : "id") ??
        `(unnamed ${kind} ${position + 1} in ${source})`;

      return {
        kind,
        subject:
          kind === "target"
            ? { _tag: "target", kind: label }
            : { _tag: "module", id: label },
        source,
        input,
      };
    });
  });
});

const resolveTemplates = Effect.fn("Authoring.resolveTemplates")(function* (
  entries: ReadonlyArray<Entry>,
  locations: Locations,
) {
  const fs = yield* FileSystem.FileSystem;

  const fields: ReadonlyArray<TemplateField> = entries.flatMap(
    (entry, entryIndex) =>
      (contributionsOf(entry) ?? []).flatMap((contribution, index) =>
        fieldsOf(contribution).flatMap(([field, value]) =>
          isTemplateRef(value)
            ? [{ entry, entryIndex, contribution: index, field, ref: value }]
            : [],
        ),
      ),
  );

  const [resolved, failed] = yield* Effect.partition(fields, (item) => {
    const issue = (
      code: "missing-template" | "invalid-template",
      reason: string,
      template: string,
    ): CatalogBuildIssue => ({
      subject: item.entry.subject,
      code,
      message: `${catalogIssueLabel(item.entry.subject)} contribution ${item.contribution} ${item.field} template ${reason}`,
      sources: [item.entry.source],
      template,
    });

    return locations.withinRoot(item.ref.url).pipe(
      Effect.mapError((reason) =>
        issue("invalid-template", reason, item.ref.url),
      ),
      Effect.flatMap(({ file, display }) =>
        fs.stat(file).pipe(
          Effect.mapError((error) =>
            Predicate.isTagged(error.reason, "NotFound")
              ? issue("missing-template", "was not found", display)
              : issue("missing-template", "could not be read", display),
          ),
          Effect.flatMap((info) =>
            info.type === "File"
              ? fs
                  .readFile(file)
                  .pipe(
                    Effect.mapError(() =>
                      issue("missing-template", "could not be read", display),
                    ),
                  )
              : Effect.fail(
                  issue("invalid-template", "is not a file", display),
                ),
          ),
          Effect.flatMap((bytes) =>
            decodeUtf8(bytes).pipe(
              Effect.mapError((reason) =>
                issue("invalid-template", reason, display),
              ),
            ),
          ),
          Effect.map((text): ResolvedTemplate => ({
            ...item,
            template: display,
            text,
          })),
        ),
      ),
    );
  });

  yield* failWhenAny(failed);

  return resolved;
});

const decodeEntries = Effect.fn("Authoring.decodeEntries")(function* (
  entries: ReadonlyArray<Entry>,
  resolved: ReadonlyArray<ResolvedTemplate>,
) {
  const templateText = new Map(
    resolved.map((item) => [
      templateFieldKey(item.entryIndex, item.contribution, item.field),
      item.text,
    ]),
  );

  // oxlint-disable-next-line anti-slop/no-unknown-returns -- Pass unvalidated definitions to the schema decoder so it can report errors at their source.
  const resolveInput = (entry: Entry, entryIndex: number): unknown => {
    const contributions = contributionsOf(entry);

    return contributions && Predicate.isObject(entry.input)
      ? {
          ...entry.input,
          contributions: contributions.map((contribution, index) =>
            Predicate.isObject(contribution)
              ? Object.fromEntries(
                  fieldsOf(contribution).map(([field, value]) => [
                    field,
                    isTemplateRef(value)
                      ? templateText.get(
                          templateFieldKey(entryIndex, index, field),
                        )
                      : value,
                  ]),
                )
              : contribution,
          ),
        }
      : entry.input;
  };

  const options = { onExcessProperty: "error", errors: "all" } as const;

  const [decoded, invalid] = yield* Effect.partition(
    entries.map((entry, index) => [entry, index] as const),
    ([entry, index]): Effect.Effect<Decoded, CatalogBuildIssue> => {
      const input = resolveInput(entry, index);

      const decode: Effect.Effect<Decoded, Schema.SchemaError> =
        entry.kind === "target"
          ? Schema.decodeUnknownEffect(TargetDefinition)(input, options).pipe(
              Effect.map((target) => ({ _tag: "target", target })),
            )
          : Schema.decodeUnknownEffect(ModuleDefinition)(input, options).pipe(
              Effect.map((module) => ({ _tag: "module", module })),
            );

      return decode.pipe(
        Effect.mapError((error) => ({
          subject: entry.subject,
          code: "invalid-shape",
          message: `${catalogIssueLabel(entry.subject)} is invalid: ${error.message}`,
          sources: [entry.source],
        })),
      );
    },
  );

  yield* failWhenAny(invalid);

  return decoded;
});

const composeMessage = (issue: CatalogIssue): string =>
  issue.code === "finalize-script"
    ? `${catalogIssueLabel(issue.subject)} declares Finalize scripts; pass finalizeScripts: "allow" to publish them`
    : issue.message;

const invalidOptions = (message: string): CatalogBuildIssue => ({
  subject: documentSubject,
  code: "invalid-options",
  message,
  sources: [],
});

/** The official document to compose beside this catalog, when it requires one. */
const officialFragment = (catalogId: string, options: BuildCatalogOptions) => {
  const requiresOfficial = options.requires?.includes("official") ?? false;

  const issues = [
    ...(requiresOfficial && options.official === undefined
      ? [
          invalidOptions(
            'requires: ["official"] needs the official catalog document as `official`; load it with loadOfficialCatalog',
          ),
        ]
      : []),
    ...(!requiresOfficial && options.official !== undefined
      ? [
          invalidOptions(
            'official is only used with requires: ["official"]; remove it or declare the dependency',
          ),
        ]
      : []),
    // References checked against another catalog would fail in the CLI.
    ...(requiresOfficial &&
    options.official !== undefined &&
    options.official.catalogId !== OFFICIAL_CATALOG_ID
      ? [
          invalidOptions(
            `official must be the official catalog (catalogId ${OFFICIAL_CATALOG_ID}), not ${options.official.catalogId}`,
          ),
        ]
      : []),
    ...(requiresOfficial && catalogId === "official"
      ? [invalidOptions("A catalog cannot require its own source")]
      : []),
  ];

  return issues.length > 0
    ? fail(issues)
    : Effect.succeed(requiresOfficial ? options.official : undefined);
};

/**
 * Fails with the issues of the first stage that reports any.
 * @internal
 */
export const buildCatalog = Effect.fnUntraced(function* (
  catalog: CatalogInput,
  options: BuildCatalogOptions,
) {
  const catalogId = yield* Schema.decodeEffect(Schema.NonEmptyString)(
    options.catalogId,
  ).pipe(
    Effect.catch(() =>
      fail([
        {
          subject: documentSubject,
          code: "invalid-options",
          message: "catalogId must be a non-empty string",
          sources: [],
        },
      ]),
    ),
  );

  const official = yield* officialFragment(catalogId, options);
  const locations = yield* makeLocations(options.root);
  const entries = yield* collectEntries(catalog, locations);

  const sourcesOf = (subject: CatalogIssueSubject) =>
    Arr.dedupe(
      entries
        .filter(
          (entry) =>
            catalogIssueKey(entry.subject) === catalogIssueKey(subject),
        )
        .map((entry) => entry.source),
    );

  const resolved = yield* resolveTemplates(entries, locations);
  const decoded = yield* decodeEntries(entries, resolved);

  const authored = {
    targets: decoded.flatMap((item) =>
      Predicate.isTagged(item, "target") ? [item.target] : [],
    ),
    modules: decoded.flatMap((item) =>
      Predicate.isTagged(item, "module") ? [item.module] : [],
    ),
  };

  const allowScripts = options.finalizeScripts === "allow";

  const composed = yield* compose(
    official === undefined ? [authored] : [official, authored],
    official === undefined
      ? { allowFinalizeScripts: allowScripts }
      : {
          // The official document is fragment 0; its own scripts always pass.
          ...(allowScripts
            ? { allowFinalizeScripts: true }
            : { trustedFragmentIndex: 0 }),
          sources: [
            { name: "official", requires: [] },
            { name: catalogId, requires: ["official"] },
          ],
        },
  ).pipe(
    Effect.catchTag("CatalogValidationError", (error) =>
      fail(
        error.details.map((issue) => ({
          subject: issue.subject,
          code: issue.code,
          message: composeMessage(issue),
          sources: sourcesOf(issue.subject),
        })),
      ),
    ),
  );

  // Official definitions only validate references; they are never published.
  const ownedBy = (
    origins: ReadonlyMap<string, string> | undefined,
    key: string,
  ) => origins === undefined || origins.get(key) === catalogId;

  const usedTemplateCapabilities = new Set(
    [...authored.targets, ...authored.modules].flatMap((definition) => [
      ...definitionTemplateStrings(definition).flatMap(templateCapabilities),
      ...contributionOptionCapabilities(definition),
    ]),
  );

  const usedTargetCapabilities = new Set([
    ...hierarchicalNameCapabilities(authored),
    ...dependencyRoleCapabilities(authored),
    ...configurationCapabilities(authored),
  ]);

  const hasEffectUnstableApis = [...authored.targets, ...authored.modules].some(
    (definition) =>
      definition.contributions.some(
        Predicate.isTagged("tsconfig-effect-unstable-apis"),
      ),
  );

  const document: CatalogDocument = {
    formatVersion: 1,
    catalogId,
    requiredCapabilities: V1_INTERPRETER_CAPABILITIES.filter((capability) =>
      capability === "target:hierarchical-name" ||
      capability === "dependency:role" ||
      capability === "dependency:shared-binding" ||
      capability === "dependency:connected-target" ||
      capability === "dependency:connected-target:many" ||
      capability === "contribution:for-each" ||
      capability === "token:dependencyPackage:target-output" ||
      capability === "target:placement" ||
      capability === "module:configuration"
        ? usedTargetCapabilities.has(capability)
        : [
              "contribution:when",
              "contribution:existing-only",
              "contribution:previous-contents",
              "contribution:after-argument",
              "contribution:following-arguments",
              "contribution:required-call",
              "condition:telemetryEnabled",
              "condition:noTelemetry",
              "condition:telemetryTraces",
              "condition:noTelemetryTraces",
              "condition:telemetryLogsOrMetrics",
              "condition:telemetryMetrics",
              "condition:telemetryLogs",
              "condition:module",
              "condition:noModule",
              "condition:hasApps",
              "token:scaffoldRecipe",
              "token:workspaceTargets",
              "token:dependencyPackage",
              "token:projectRoot",
              "token:targetPathJson",
              "token:runCommand",
              "token:connectionIdentifier",
            ].includes(capability)
          ? usedTemplateCapabilities.has(capability)
          : capability !== "contribution:tsconfig-effect-unstable-apis" ||
            hasEffectUnstableApis,
    ),
    // oxlint-disable-next-line anti-slop/no-conditional-empty-object-spread -- Only catalogs composed with Official declare the requires key.
    ...(official === undefined ? {} : { requires: ["official"] }),
    targets: composed.targets.filter((target) =>
      ownedBy(composed.origins?.targets, target.kind),
    ),
    modules: composed.modules.filter((module) =>
      ownedBy(composed.origins?.modules, module.id),
    ),
  };

  yield* validateCapabilities(document).pipe(
    Effect.catchTag("CatalogCapabilityError", (error) =>
      fail(
        error.details.flatMap(({ subject, capability }) => {
          const issue: CatalogBuildIssue = {
            subject,
            code: "unsupported-capability",
            message: Predicate.isTagged(subject, "document")
              ? `Catalog declares unsupported capability ${capability}`
              : `${catalogIssueLabel(subject)} uses unsupported capability ${capability}`,
            sources: sourcesOf(subject),
          };

          const owned = (item: { readonly subject: CatalogIssueSubject }) =>
            catalogIssueKey(item.subject) === catalogIssueKey(subject);

          const templates = resolved
            .filter((item) => owned(item.entry))
            .filter((item) =>
              templateCapabilities(item.text).includes(capability),
            )
            .map((item) => ({ ...issue, template: item.template }));

          const inline = entries
            .filter(owned)
            .some((entry) =>
              inlineStrings(entry.input)
                .flatMap(templateCapabilities)
                .includes(capability),
            );

          return inline || templates.length === 0
            ? [issue, ...templates]
            : templates;
        }),
      ),
    ),
  );

  const json = yield* Schema.encodeEffect(
    Schema.fromJsonString(CatalogDocument),
  )(document).pipe(Effect.orDie);

  const provenance = entries.map((entry, entryIndex): DefinitionProvenance => {
    const definition = Option.fromNullishOr(decoded[entryIndex]).pipe(
      Option.map((item) =>
        Predicate.isTagged(item, "target") ? item.target : item.module,
      ),
    );

    return {
      subject: entry.subject,
      source: entry.source,
      templates: resolved
        .filter((item) => item.entryIndex === entryIndex)
        .flatMap((item) =>
          Option.match(
            Option.flatMap(definition, (value) =>
              Option.fromNullishOr(value.contributions[item.contribution]),
            ),
            {
              onNone: () => [],
              onSome: (contribution) => [
                {
                  contribution: item.contribution,
                  field: item.field,
                  contributionPath: contribution.path,
                  template: item.template,
                },
              ],
            },
          ),
        ),
    };
  });

  return {
    json: `${json}\n`,
    document,
    provenance,
  } satisfies BuildCatalogResult;
});
