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
  withV1MarkdownIndexMarkers,
} from "@repo/catalog/Protocol";
import {
  CatalogDocument,
  type CatalogIssue,
  CatalogIssueSubject,
  catalogIssueKey,
  catalogIssueLabel,
  ModuleDefinition,
  TargetDefinition,
  OFFICIAL_CATALOG_ID,
} from "@repo/domain/Catalog";
import {
  Array as Arr,
  Data,
  Effect,
  FileSystem,
  Option,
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
import type { TemplateRef } from "../Template";
import { resolveTemplateKey } from "./conditions";
import { isTemplateRef } from "./contract";
import { decodeUtf8, makeLocations, type Locations } from "./locations";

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

/**
 * A failed edit occupies a position before the next materialized contribution.
 *
 * @internal
 */
export type FileFailure = { contribution: number; issue: CatalogBuildIssue };

type ResolvedTemplate = {
  readonly template: string;
  readonly text: string;
} & TemplateField;

type Decoded = Data.TaggedEnum<{
  target: { target: TargetDefinition };
  module: { module: ModuleDefinition };
}>;

const Decoded = Data.taggedEnum<Decoded>();

const documentSubject = CatalogIssueSubject.cases.document.make({});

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
const inlineStrings = (value: unknown): ReadonlyArray<string> => {
  if (Predicate.isString(value)) return [value];

  if (isTemplateRef(value)) return [];

  if (Array.isArray(value)) return value.flatMap(inlineStrings);

  return Predicate.isObject(value)
    ? Object.values(value).flatMap(inlineStrings)
    : [];
};

const templateFieldKey = (
  entryIndex: number,
  contribution: number,
  field: string,
) => `${entryIndex}:${contribution}:${field}`;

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
      Effect.mapBoth({
        onSuccess: ({ display }) => display,
        onFailure: (reason): CatalogBuildIssue => ({
          subject: documentSubject,
          code: "invalid-options",
          message: `Definition source ${group.source} ${reason}`,
          sources: [],
        }),
      }),
    ),
  );

  yield* failWhenAny(invalid);

  return groups.flatMap(([kind, group], index) => {
    const source = sources[index] ?? group.source;

    return definitionsOf(group.definitions).map((input, position): Entry => {
      const label =
        stringField(input, kind === "target" ? "kind" : "id") ??
        `(unnamed ${kind} ${position + 1} in ${source})`;

      return {
        kind,
        subject:
          kind === "target"
            ? CatalogIssueSubject.cases.target.make({ kind: label })
            : CatalogIssueSubject.cases.module.make({ id: label }),
        source,
        input,
      };
    });
  });
});

const resolveTemplates = Effect.fn("Authoring.resolveTemplates")(function* (
  entries: ReadonlyArray<Entry>,
  locations: Locations,
  generatedFailures:
    | ReadonlyMap<string, ReadonlyArray<FileFailure>>
    | undefined,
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

  const [resolved, failed] = yield* Effect.partition(
    fields,
    Effect.fnUntraced(function* (item) {
      const path = stringField(
        contributionsOf(item.entry)?.[item.contribution],
        "path",
      );

      const located = generatedFailures !== undefined && path !== undefined;

      const issue = (
        code: "missing-template" | "invalid-template",
        reason: string,
        template: string,
      ) => ({
        entryIndex: item.entryIndex,
        contribution: item.contribution,
        issue: {
          subject: item.entry.subject,
          code,
          message: located
            ? `${item.field} template ${reason}`
            : `${catalogIssueLabel(item.entry.subject)} contribution ${item.contribution} ${item.field} template ${reason}`,
          sources: [item.entry.source],
          template,
          ...(located && { destination: path }),
        } satisfies CatalogBuildIssue,
      });

      const locate =
        item.ref.relativeTo === "root"
          ? locations.fromRoot
          : locations.withinRoot;

      const { file, display } = yield* locate(item.ref.url).pipe(
        Effect.mapError((reason) =>
          issue("invalid-template", reason, item.ref.url),
        ),
      );

      const info = yield* fs
        .stat(file)
        .pipe(
          Effect.mapError((error) =>
            issue(
              "missing-template",
              Predicate.isTagged(error.reason, "NotFound")
                ? "was not found"
                : "could not be read",
              display,
            ),
          ),
        );

      if (info.type !== "File")
        return yield* Effect.fail(
          issue("invalid-template", "is not a file", display),
        );

      const bytes = yield* fs
        .readFile(file)
        .pipe(
          Effect.mapError(() =>
            issue("missing-template", "could not be read", display),
          ),
        );

      const text = yield* decodeUtf8(bytes).pipe(
        Effect.flatMap((text) => resolveTemplateKey(item.ref, text)),
        Effect.mapError((reason) => issue("invalid-template", reason, display)),
      );

      return { ...item, template: display, text } satisfies ResolvedTemplate;
    }),
  );

  const generated = entries.flatMap((entry, entryIndex) =>
    (generatedFailures?.get(catalogIssueKey(entry.subject)) ?? []).map(
      (failure) => ({ ...failure, entryIndex }),
    ),
  );

  // Failed generators at an offset precede the template in the next surviving edit.
  const ordered = [...generated, ...failed].sort(
    (a, b) => a.entryIndex - b.entryIndex || a.contribution - b.contribution,
  );

  yield* failWhenAny(ordered.map(({ issue }) => issue));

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
              Effect.map((target) => Decoded.target({ target })),
            )
          : Schema.decodeUnknownEffect(ModuleDefinition)(input, options).pipe(
              Effect.map((module) => Decoded.module({ module })),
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

/** @internal */
export const validateCatalogId = (id: string) =>
  Schema.decodeEffect(Schema.NonEmptyString)(id).pipe(
    Effect.mapError(() => [
      invalidOptions("catalogId must be a non-empty string"),
    ]),
  );

/**
 * Check the selected validation document before building the extension.
 *
 * @internal
 */
export const officialFragment = (
  catalogId: string,
  requires: BuildCatalogOptions["requires"],
  official: CatalogDocument | undefined,
): Effect.Effect<
  CatalogDocument | undefined,
  ReadonlyArray<CatalogBuildIssue>
> => {
  const requiresOfficial = requires?.includes("official") ?? false;

  const issues = [
    ...(requiresOfficial && official === undefined
      ? [
          invalidOptions(
            'requires: ["official"] needs the official catalog document as `official`; load it with loadOfficialCatalog',
          ),
        ]
      : []),
    ...(!requiresOfficial && official !== undefined
      ? [
          invalidOptions(
            'official is only used with requires: ["official"]; remove it or declare the dependency',
          ),
        ]
      : []),
    // References checked against another catalog would fail in the CLI.
    ...(requiresOfficial &&
    official !== undefined &&
    official.catalogId !== OFFICIAL_CATALOG_ID
      ? [
          invalidOptions(
            `official must be the official catalog (catalogId ${OFFICIAL_CATALOG_ID}), not ${official.catalogId}`,
          ),
        ]
      : []),
    ...(requiresOfficial &&
    (catalogId === "official" || catalogId === OFFICIAL_CATALOG_ID)
      ? [invalidOptions("A catalog cannot require its own source")]
      : []),
  ];

  return issues.length > 0
    ? fail(issues)
    : Effect.succeed(requiresOfficial ? official : undefined);
};

const composeEntries = Effect.fnUntraced(function* (
  entries: ReadonlyArray<Entry>,
  decoded: ReadonlyArray<Decoded>,
  options: BuildCatalogOptions,
  official: CatalogDocument | undefined,
) {
  const sourcesOf = (subject: CatalogIssueSubject) =>
    Arr.dedupe(
      entries.flatMap((entry) =>
        catalogIssueKey(entry.subject) === catalogIssueKey(subject)
          ? [entry.source]
          : [],
      ),
    );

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
            { name: options.catalogId, requires: ["official"] },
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

  return { authored, composed, sourcesOf };
});

/**
 * Check declaration metadata against the linked catalogs before opening templates.
 *
 * @internal
 */
export const validateMetadata = Effect.fnUntraced(function* (
  entries: ReadonlyArray<Entry>,
  options: BuildCatalogOptions,
) {
  const decoded = yield* decodeEntries(entries, []);
  yield* composeEntries(entries, decoded, options, options.official);
});

/**
 * Fails with the issues of the first stage that reports any.
 * @internal
 */
export const buildCatalog = Effect.fnUntraced(function* (
  catalog: CatalogInput,
  options: BuildCatalogOptions,
  generatedFailures?: ReadonlyMap<string, ReadonlyArray<FileFailure>>,
) {
  const catalogId = yield* validateCatalogId(options.catalogId);

  const official = yield* officialFragment(
    catalogId,
    options.requires,
    options.official,
  );

  const locations = yield* makeLocations(options.root);
  const entries = yield* collectEntries(catalog, locations);

  const resolved = yield* resolveTemplates(
    entries,
    locations,
    generatedFailures,
  );

  const decoded = yield* decodeEntries(entries, resolved);

  const { authored, composed, sourcesOf } = yield* composeEntries(
    entries,
    decoded,
    options,
    official,
  );

  // Official definitions only validate references; they are never published.
  const ownedBy = (
    origins: ReadonlyMap<string, string> | undefined,
    key: string,
  ) => origins === undefined || origins.get(key) === catalogId;

  const usedDefinitionCapabilities = new Set(
    [...authored.targets, ...authored.modules].flatMap((definition) => [
      ...definition.contributions.map(
        (contribution) => `contribution:${contribution._tag}`,
      ),
      ...definitionTemplateStrings(definition).flatMap(templateCapabilities),
      ...contributionOptionCapabilities(definition),
    ]),
  );

  const usedTargetCapabilities = new Set([
    ...hierarchicalNameCapabilities(authored),
    ...dependencyRoleCapabilities(authored),
    ...configurationCapabilities(authored),
  ]);

  const document = withV1MarkdownIndexMarkers({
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
        : ![
            "contribution:when",
            "contribution:env-example",
            "contribution:env-example-group",
            "contribution:markdown-section",
            "contribution:markdown-index",
            "contribution:tsconfig-effect-unstable-apis",
            "contribution:existing-only",
            "contribution:create-only",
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
          ].includes(capability) || usedDefinitionCapabilities.has(capability),
    ),
    // oxlint-disable-next-line anti-slop/no-conditional-empty-object-spread -- Only catalogs composed with Official declare the requires key.
    ...(official === undefined ? {} : { requires: ["official"] }),
    targets: composed.targets.filter((target) =>
      ownedBy(composed.origins?.targets, target.kind),
    ),
    modules: composed.modules.filter((module) =>
      ownedBy(composed.origins?.modules, module.id),
    ),
  });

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
            .map((item) => {
              const destination = stringField(
                contributionsOf(item.entry)?.[item.contribution],
                "path",
              );

              return {
                ...issue,
                template: item.template,
                ...(generatedFailures !== undefined &&
                  destination !== undefined && { destination }),
              };
            });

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
