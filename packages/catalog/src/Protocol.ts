/**
 * The v1 catalog wire format: decode a catalog document and check the
 * interpreter capabilities its definitions use.
 */
import {
  CatalogCapabilityIssue,
  Contribution,
  CatalogCapabilityError,
  CatalogDocument,
  type CatalogFragment,
  type CatalogDefinition,
  CatalogIssueSubject,
} from "@repo/domain/Catalog";
import {
  parseTemplate,
  templateConditionNames,
  templateTokenNames,
} from "@repo/domain/Plan";
import { Array as Arr, Effect, Predicate, Schema } from "effect";
import {
  dependencyTarget,
  supportedOnTargetKind,
} from "./internal/definitionTargets";

export {
  readMarkdownIndexSeed,
  withV1MarkdownIndexMarkers,
} from "./internal/markdownIndex";

const contributionTags = [
  "file",
  "env-example",
  "markdown-section",
  "markdown-index",
  "pkg-json-entry",
  "tsconfig-effect-unstable-apis",
  "ts-call-arg",
  "ts-object-field",
  "jsx-slot",
] as const;

/** Required even when every templated field contains only literal text. */
export const TEMPLATE_SYNTAX_CAPABILITY = "syntax:stack-template";

export const V1_INTERPRETER_CAPABILITIES: ReadonlyArray<string> = [
  TEMPLATE_SYNTAX_CAPABILITY,
  ...contributionTags.map((tag) => `contribution:${tag}`),
  ...templateTokenNames.map((name) => `token:${name}`),
  ...templateConditionNames.map((name) => `condition:${name}`),
  "target:hierarchical-name",
  "target:placement",
  "module:configuration",
  "token:dependencyPackage",
  "token:dependencyPackage:target-output",
  "dependency:role",
  "dependency:shared-binding",
  "dependency:connected-target",
  "dependency:connected-target:many",
  "contribution:for-each",
  "contribution:when",
  "contribution:existing-only",
  "contribution:create-only",
  "contribution:env-example-group",
  "contribution:previous-contents",
  "contribution:after-argument",
  "contribution:following-arguments",
  "contribution:required-call",
];

/** Interpreter capabilities one template string needs, including syntax faults. */
export const templateCapabilities = (text: string): ReadonlyArray<string> => {
  const parts = parseTemplate(text);

  return parts === undefined
    ? ["syntax:malformed-template"]
    : parts.flatMap((part) => {
        if (part.kind === "token") return [`token:${part.name}`];

        if (part.kind === "dependency-package")
          return ["token:dependencyPackage"];

        if (part.kind === "if") return [`condition:${part.field}`];

        return [];
      });
};

type ImportSpec = {
  readonly moduleSpecifier: string;
  readonly namedImports?: ReadonlyArray<string> | undefined;
  readonly defaultImport?: string | undefined;
  readonly namespaceImport?: string | undefined;
};

const importStrings = (spec: ImportSpec | undefined) =>
  spec === undefined
    ? []
    : [
        spec.moduleSpecifier,
        ...(spec.namedImports ?? []),
        ...(spec.defaultImport === undefined ? [] : [spec.defaultImport]),
        ...(spec.namespaceImport === undefined ? [] : [spec.namespaceImport]),
      ];

/** A contribution's strings, with its code fields when `code` is set. */
const contributionStrings = (
  contribution: Contribution,
  code: boolean,
): ReadonlyArray<string> =>
  Contribution.match(contribution, {
    file: ({ path, contents, previousContents }) =>
      previousContents === undefined
        ? [path, contents]
        : [path, contents, previousContents],
    "env-example": ({ path, value, comment }) => [path, value, comment],
    "markdown-section": ({ path, contents }) => [path, contents],
    "markdown-index": ({ path, contents }) => [path, contents],
    "pkg-json-entry": ({ path, name, value }) => [path, name, value],
    "tsconfig-effect-unstable-apis": ({ path }) => [path],
    "ts-call-arg": (c) =>
      code
        ? [
            c.path,
            c.argument,
            ...(c.afterArgument === undefined ? [] : [c.afterArgument]),
            ...(c.requiredCall?.argumentLists.flat() ?? []),
            ...Object.entries(c.requiredCall?.namedImports ?? {}).flat(),
            ...importStrings(c.import),
          ]
        : [c.path],
    "ts-object-field": (c) =>
      code ? [c.path, c.field, c.value, ...importStrings(c.import)] : [c.path],
    "jsx-slot": (c) =>
      code ? [c.path, c.content, ...importStrings(c.import)] : [c.path],
  });

/** Strings a contribution interprets. A `forEach` repetition also interprets its code. */
const contributionTemplateStrings = (
  contribution: Contribution,
): ReadonlyArray<string> =>
  contributionStrings(contribution, contribution.forEach !== undefined);

/** Strings interpreted by Plan and Finalize. Other fields are literal. */
export const definitionTemplateStrings = (
  definition: CatalogDefinition,
): ReadonlyArray<string> => [
  ...definition.contributions.flatMap(contributionTemplateStrings),
  ...(definition.scripts ?? []).flatMap(({ command, workdir }) =>
    workdir === undefined ? [command] : [command, workdir],
  ),
  ...(definition.nextSteps ?? []),
];

const usesConnectionIdentifier = (text: string) =>
  parseTemplate(text)?.some(
    (part) => part.kind === "token" && part.name === "connectionIdentifier",
  ) ?? false;

// Strings a definition interprets outside the `forEach` repetitions `repeats` accepts.
const templateStringsOutside = (
  definition: CatalogDefinition,
  repeats: (forEach: string | undefined) => boolean,
) => [
  ...definition.contributions
    .filter(({ forEach }) => !repeats(forEach))
    .flatMap(contributionTemplateStrings),
  ...(definition.scripts ?? []).flatMap(({ command, workdir }) =>
    workdir === undefined ? [command] : [command, workdir],
  ),
  ...(definition.nextSteps ?? []),
];

// Only a `forEach` repetition has a connection to name.
const connectionTokenCapabilities = (definition: CatalogDefinition) =>
  templateStringsOutside(definition, (forEach) => forEach !== undefined).some(
    usesConnectionIdentifier,
  )
    ? ["token:connectionIdentifier:outside-for-each"]
    : [];

// A many-target role names one package per repetition of its own `forEach`, so
// any other use of `<module>/<role>`, in any definition, would stay a raw token.
// Literal code fields are scanned too, since Apply would write the token verbatim.
const manyRolePackageCapabilities = (
  definition: CatalogDefinition,
  manyRoles: ReadonlySet<string>,
) => {
  const owner = "supportedOn" in definition ? definition.id : undefined;

  const leaks = (allowed: string | undefined) => (text: string) =>
    parseTemplate(text)?.some(
      (part) =>
        part.kind === "dependency-package" &&
        manyRoles.has(part.key) &&
        part.key !== allowed,
    ) ?? false;

  return definition.contributions.some((contribution) =>
    contributionStrings(contribution, true).some(
      leaks(
        owner === undefined || contribution.forEach === undefined
          ? undefined
          : `${owner}/${contribution.forEach}`,
      ),
    ),
  ) || templateStringsOutside(definition, () => true).some(leaks(undefined))
    ? ["token:dependencyPackage:outside-for-each"]
    : [];
};

const hasDependencyPackage = (text: string) =>
  parseTemplate(text)?.some(({ kind }) => kind === "dependency-package") ??
  false;

const dependencyPackageCapabilities = (definition: CatalogDefinition) => {
  if (!definitionTemplateStrings(definition).some(hasDependencyPackage))
    return [];

  const workspace =
    "supportedOn" in definition
      ? definition.supportedOn.every(
          (rule) => supportedOnTargetKind(rule) === "workspace",
        )
      : definition.kind === "workspace";

  const invalidOutput =
    definition.contributions.some(
      (contribution) =>
        hasDependencyPackage(contribution.path) ||
        (Predicate.isTagged(contribution, "pkg-json-entry") &&
          hasDependencyPackage(contribution.value)),
    ) ||
    (definition.scripts ?? []).some(
      ({ command, workdir }) =>
        hasDependencyPackage(command) ||
        (workdir !== undefined && hasDependencyPackage(workdir)),
    ) ||
    (definition.nextSteps ?? []).some(hasDependencyPackage);

  if (invalidOutput) return ["token:dependencyPackage:output-only"];

  return workspace ? [] : ["token:dependencyPackage:target-output"];
};

const definitionHierarchicalNameCapabilities = (
  definition: CatalogDefinition,
): ReadonlyArray<string> => {
  const names =
    "supportedOn" in definition
      ? [
          ...definition.supportedOn.flatMap((rule) =>
            Predicate.isTagged(rule, "identity") ? [rule.identity.name] : [],
          ),
          ...definition.dependencies.flatMap((dependency) => {
            const target = dependencyTarget(dependency);

            return target === "self" ? [] : [target.name];
          }),
        ]
      : [definition.defaultName ?? ""];

  return names.some((name) => name.includes("/"))
    ? ["target:hierarchical-name"]
    : [];
};

/** Capabilities required by structured target names, excluding template text. */
export const hierarchicalNameCapabilities = (
  fragment: CatalogFragment,
): ReadonlyArray<string> =>
  Arr.dedupe(
    [...fragment.targets, ...fragment.modules].flatMap(
      definitionHierarchicalNameCapabilities,
    ),
  );

const definitionDependencyRoleCapabilities = (definition: CatalogDefinition) =>
  "supportedOn" in definition
    ? definition.dependencies
        .flatMap((dependency) => [
          ...(dependency.role !== undefined ? ["dependency:role"] : []),
          ...(Predicate.isTagged(dependency, "required-module") &&
          dependency.bindingModule !== undefined
            ? ["dependency:shared-binding"]
            : []),
          ...(Predicate.isTagged(dependency, "required-target") &&
          dependency.fromModule !== undefined
            ? ["dependency:connected-target"]
            : []),
          ...(Predicate.isTagged(dependency, "required-target") &&
          dependency.cardinality === "many"
            ? ["dependency:connected-target:many"]
            : []),
        ])
        .concat(
          definition.contributions.some(({ forEach }) => forEach !== undefined)
            ? ["contribution:for-each"]
            : [],
        )
    : [];

/** Capabilities needed by named target dependencies. */
export const dependencyRoleCapabilities = (
  fragment: CatalogFragment,
): ReadonlyArray<string> =>
  Arr.dedupe([
    ...fragment.modules.flatMap(definitionDependencyRoleCapabilities),
    ...[...fragment.targets, ...fragment.modules]
      .flatMap(dependencyPackageCapabilities)
      .filter(
        (capability) => capability === "token:dependencyPackage:target-output",
      ),
  ]);

const definitionConfigurationCapabilities = (definition: CatalogDefinition) => {
  if ("supportedOn" in definition)
    return definition.projectDatabase ||
      definition.configurationValue ||
      definition.configurationDefaults
      ? ["module:configuration"]
      : [];

  return definition.placement ? ["target:placement"] : [];
};

/** Capabilities required by catalog-defined placement and project choices. */
export const configurationCapabilities = (
  fragment: CatalogFragment,
): ReadonlyArray<string> =>
  Arr.dedupe(
    [...fragment.targets, ...fragment.modules].flatMap(
      definitionConfigurationCapabilities,
    ),
  );

/** Interpreter capabilities required by optional contribution fields in this definition. */
export const contributionOptionCapabilities = (
  definition: CatalogDefinition,
): ReadonlyArray<string> =>
  definition.contributions.flatMap((contribution) => [
    ...(Predicate.isTagged(contribution, "env-example") &&
    (contribution.group !== undefined || contribution.comment === "")
      ? ["contribution:env-example-group"]
      : []),
    ...(Predicate.isTagged(contribution, "file") &&
    contribution.previousContents !== undefined
      ? ["contribution:previous-contents"]
      : []),
    ...(Predicate.isTagged(contribution, "file") && contribution.existingOnly
      ? ["contribution:existing-only"]
      : []),
    ...(Predicate.isTagged(contribution, "file") && contribution.createOnly
      ? ["contribution:create-only"]
      : []),
    ...(contribution.when === undefined
      ? []
      : ["contribution:when", `condition:${contribution.when}`]),
    ...(Predicate.isTagged(contribution, "ts-call-arg") &&
    contribution.requiredCall
      ? ["contribution:required-call"]
      : []),
    ...(Predicate.isTagged(contribution, "ts-call-arg") &&
    contribution.afterArgument !== undefined
      ? [
          "contribution:after-argument",
          ...(contribution.allowFollowingArguments
            ? ["contribution:following-arguments"]
            : []),
        ]
      : []),
  ]);

const definitionCapabilities = (
  definition: CatalogDefinition,
  manyRoles: ReadonlySet<string>,
): ReadonlySet<string> =>
  new Set([
    ...definition.contributions.map(
      (contribution) => `contribution:${contribution._tag}`,
    ),
    ...contributionOptionCapabilities(definition),
    ...definitionHierarchicalNameCapabilities(definition),
    ...definitionDependencyRoleCapabilities(definition),
    ...definitionConfigurationCapabilities(definition),
    ...definitionTemplateStrings(definition).flatMap(templateCapabilities),
    ...dependencyPackageCapabilities(definition),
    ...connectionTokenCapabilities(definition),
    ...manyRolePackageCapabilities(definition, manyRoles),
  ]);

/** Reject unsupported operations and undeclared capabilities used by definitions. */
export const validateCapabilities = Effect.fn("Catalog.validateCapabilities")(
  function* (
    document: CatalogDocument,
    interpreterCapabilities: ReadonlyArray<string> = V1_INTERPRETER_CAPABILITIES,
  ) {
    const supported = new Set(interpreterCapabilities);
    const declared = new Set(document.requiredCapabilities);
    const documentSubject = CatalogIssueSubject.cases.document.make({});

    // shortcut: sees only this document's modules, so a reference to another
    // catalog's many-target role is not caught; check the composed catalog if that matters.
    const manyRoles = new Set(
      document.modules.flatMap((module) =>
        module.dependencies.flatMap((dependency) =>
          Predicate.isTagged(dependency, "required-target") &&
          dependency.cardinality === "many"
            ? [`${module.id}/${dependency.role}`]
            : [],
        ),
      ),
    );

    const users = [
      ...document.targets.map((target) => ({
        subject: CatalogIssueSubject.cases.target.make({ kind: target.kind }),
        capabilities: definitionCapabilities(target, manyRoles),
      })),
      ...document.modules.map((module) => ({
        subject: CatalogIssueSubject.cases.module.make({ id: module.id }),
        capabilities: definitionCapabilities(module, manyRoles),
      })),
    ];

    const details = [
      ...(declared.has(TEMPLATE_SYNTAX_CAPABILITY)
        ? []
        : [
            CatalogCapabilityIssue.make({
              subject: documentSubject,
              capability: TEMPLATE_SYNTAX_CAPABILITY,
            }),
          ]),
      ...document.requiredCapabilities
        .filter((capability) => !supported.has(capability))
        .map((capability) =>
          CatalogCapabilityIssue.make({ subject: documentSubject, capability }),
        ),
      ...Arr.dedupe(users.flatMap(({ capabilities }) => [...capabilities]))
        .filter(
          (capability) =>
            !supported.has(capability) || !declared.has(capability),
        )
        .flatMap((capability) =>
          users.flatMap(({ subject, capabilities }) =>
            capabilities.has(capability)
              ? [CatalogCapabilityIssue.make({ subject, capability })]
              : [],
          ),
        ),
    ];

    if (details.length > 0)
      return yield* new CatalogCapabilityError({ details });

    return document;
  },
);

/** Validate one source without requiring its references to resolve yet. */
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- Decode raw catalog input before treating it as a protocol document.
export const decodeDocument = (input: unknown) =>
  Schema.decodeUnknownEffect(CatalogDocument)(input, {
    onExcessProperty: "error",
  }).pipe(Effect.flatMap(validateCapabilities));
