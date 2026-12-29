import {
  type CatalogDocument,
  DependencyRole,
  catalogIssueKey,
  catalogIssueLabel,
  CatalogIssueSubject,
} from "@repo/domain/Catalog";
import {
  Array as Arr,
  Context,
  Effect,
  Order,
  Predicate,
  Schema,
} from "effect";
import {
  BuildRoot,
  CatalogBuildError,
  type BuildOptions,
  type BuildCatalogOptions,
  type CatalogBuildIssue,
} from "../Build";
import type {
  module,
  target,
  ModuleOptions,
  TargetOptions,
  Registration,
  Selector,
  ModuleSelector,
  TargetInput,
  ModuleInput,
  DefinitionGroup,
  CatalogInput,
} from "../Define";
import type { Edit } from "../Template";
import {
  buildCatalog,
  officialFragment,
  validateMetadata,
  validateCatalogId,
  type FileFailure,
} from "./build";
import { configurationIssues } from "./configuration";
import {
  requirement,
  encodeDependency,
  moduleId,
  packageRoles,
} from "./dependencies";
import { makeLocations } from "./locations";
import { isInlineEdit, renderEdits } from "./render";
import { isOfficial, local, supportedOn, targetKind } from "./selectors";

type Declaration<E, R> =
  | { type: "target"; options: TargetOptions<ReadonlyArray<Edit<E, R>>> }
  | {
      type: "module";
      id: string;
      options: ModuleOptions<ReadonlyArray<Edit<E, R>>>;
    };

type Included =
  | { type: "target"; options: TargetInput }
  | { type: "module"; id: string; options: ModuleInput };

type Registered<E = unknown, R = unknown> = (
  | (Declaration<E, R> & { identity: symbol })
  | (Included & { included: true })
) & {
  source: string;
  position: string;
};

/** @internal */
export type BuildServices<R> = R extends Registration<infer Later> ? Later : R;

type Registry<R> = {
  declarations: Set<Registered<unknown, R>>;
  included: Set<DefinitionGroup<TargetInput | ModuleInput>>;
};

const registry = <R, Later = unknown>() =>
  Context.Service<Registration<R>, Registry<Later>>(
    "@stack-effect/author/Registry",
  );

/** @internal */
export const register = <R>(record: Registered) =>
  Effect.map(registry<R>(), ({ declarations }) => {
    declarations.add(record);
  });

/** @internal */
export const includeGroups = (groups: CatalogInput) =>
  Effect.map(registry<never>(), ({ declarations, included }) => {
    const include = <A extends TargetInput | ModuleInput>(
      group: DefinitionGroup<A>,
      describe: (input: A) => Included,
    ) => {
      if (included.has(group)) return;
      included.add(group);
      group.definitions.forEach((input, index) => {
        declarations.add({
          ...describe(input),
          included: true,
          source: group.source,
          position: `#definitions[${index}]`,
        });
      });
    };

    for (const group of groups.targets)
      include(group, (options) => ({ type: "target", options }));

    for (const group of groups.modules)
      include(group, (options) => ({
        type: "module",
        id: options.id,
        options,
      }));
  });

// Skip the public constructor and retain the publisher's call site, even after bundling.
/** @internal */
export const declarationSource = (
  constructor: typeof target | typeof module,
) => {
  const error = new Error();
  Error.captureStackTrace(error, constructor);
  const frame = error.stack?.split("\n")[1];

  const location = frame?.match(
    /(?:\(|at )((?:file:\/\/|\/|[A-Za-z]:[\\/]).+?)(:\d+(?::\d+)?)\)?$/,
  );

  return {
    source: location?.[1] ?? "(unknown declaration)",
    position: location?.[2] ?? "",
  };
};

const subjectOf = (record: Registered): CatalogIssueSubject =>
  record.type === "target"
    ? CatalogIssueSubject.cases.target.make({ kind: record.options.kind })
    : CatalogIssueSubject.cases.module.make({ id: record.id });

const targetReference = (selector: Selector) => {
  const kind = targetKind(selector);

  return {
    selector,
    expected: "target",
    subject: Predicate.isString(kind)
      ? CatalogIssueSubject.cases.target.make({ kind })
      : undefined,
  };
};

const moduleReference = (selector: ModuleSelector) => {
  const id = moduleId(selector);

  return {
    selector,
    expected: "module",
    subject: Predicate.isString(id)
      ? CatalogIssueSubject.cases.module.make({ id })
      : undefined,
  };
};

const references = (record: Registered) => {
  if (record.type === "target")
    return (record.options.requiredModules ?? []).map(moduleReference);

  const refs: Array<
    ReturnType<typeof targetReference | typeof moduleReference>
  > =
    "included" in record
      ? record.options.supportedOn.map((rule) =>
          targetReference(
            Predicate.isTagged(rule, "kind") ? rule.kind : rule.identity.kind,
          ),
        )
      : record.options.on.map(targetReference);

  for (const dependency of record.options.dependencies ?? []) {
    if (!(requirement in dependency)) {
      if (Predicate.isTagged(dependency, "required-module"))
        refs.push(moduleReference(dependency.moduleId));
      continue;
    }

    const spec = dependency[requirement];

    if ("module" in spec) {
      refs.push(moduleReference(spec.module));

      if (spec.on) refs.push(targetReference(spec.on));
    } else {
      refs.push(targetReference(spec.target));

      if (spec.fromModule !== undefined)
        refs.push(moduleReference(spec.fromModule));
    }
  }

  return refs;
};

const site = (record: Registered) => record.source + record.position;

const resolveOfficial = Effect.fnUntraced(function* <E, R>(
  id: string,
  options: BuildOptions<E, R>,
) {
  const official = Effect.isEffect(options.official)
    ? yield* options.official
    : options.official;

  return yield* officialFragment(id, ["official"], official).pipe(
    Effect.mapError((issues) => new CatalogBuildError({ issues })),
  );
});

const officialKeys = (official: CatalogDocument | undefined) =>
  new Set([
    ...(official?.targets ?? []).map(({ kind }) =>
      catalogIssueKey(CatalogIssueSubject.cases.target.make({ kind })),
    ),
    ...(official?.modules ?? []).map(({ id }) =>
      catalogIssueKey(CatalogIssueSubject.cases.module.make({ id })),
    ),
  ]);

const resolvesReference = (
  selector: Selector | ModuleSelector,
  registered: Registered | undefined,
  inOfficial: boolean,
) => {
  if (isOfficial(selector)) return inOfficial;

  if (Predicate.isString(selector))
    return registered !== undefined || inOfficial;

  return (
    registered !== undefined &&
    "identity" in registered &&
    local in selector &&
    selector[local] === registered.identity
  );
};

const validate = Effect.fnUntraced(function* <E, R>(
  records: ReadonlyArray<Registered>,
  id: string,
  options: BuildOptions<E, R>,
) {
  const byKey = Arr.groupBy(records, (r) => catalogIssueKey(subjectOf(r)));
  const issues: Array<CatalogBuildIssue> = [];

  for (const group of Object.values(byKey)) {
    if (group.length === 1) continue;
    const subject = subjectOf(group[0]);
    issues.push({
      subject,
      sources: group.map(site),
      code: "duplicate-id",
      message: `Duplicate ${catalogIssueLabel(subject)}`,
    });
  }

  if (issues.length) return yield* new CatalogBuildError({ issues });
  const entries = records.map((owner) => ({ owner, refs: references(owner) }));

  const linked =
    (options.requires ?? []).includes("official") ||
    entries.some(({ refs }) =>
      refs.some(({ selector }) => isOfficial(selector)),
    );

  const official = linked ? yield* resolveOfficial(id, options) : undefined;
  const externalKeys = officialKeys(official);

  for (const { owner, refs } of entries) {
    const subject = subjectOf(owner);

    if (externalKeys.has(catalogIssueKey(subject))) {
      issues.push({
        subject,
        sources: [site(owner)],
        code: "duplicate-id",
        message: `Duplicate ${catalogIssueLabel(subject)} in ${id} and official`,
      });
    }

    if (owner.type === "module" && !("included" in owner))
      issues.push(
        ...configurationIssues(owner.id, owner.source, owner.options),
      );

    for (const ref of refs) {
      if (!ref.subject) {
        issues.push({
          subject,
          sources: [site(owner)],
          code: "missing-reference",
          message: `${catalogIssueLabel(subject)} expected a ${ref.expected} reference`,
        });
        continue;
      }

      const key = catalogIssueKey(ref.subject);
      const found = byKey[key]?.[0];
      const { selector } = ref;

      if (resolvesReference(selector, found, externalKeys.has(key))) continue;
      issues.push({
        subject,
        sources: found ? [site(owner), site(found)] : [site(owner)],
        code: "missing-reference",
        message: `${catalogIssueLabel(subject)} references unpublished ${catalogIssueLabel(ref.subject)}${isOfficial(selector) ? " in Official" : ""}`,
      });
    }
  }

  if (issues.length) return yield* new CatalogBuildError({ issues });

  return official;
});

const validRole = Schema.is(DependencyRole);

const metadataOf = (record: Registered) => {
  if (record.type === "target") {
    const { requiredModules, ...metadata } = record.options;

    return {
      kind: "target" as const,
      input: {
        ...metadata,
        ...(requiredModules && {
          requiredModules: requiredModules.map(moduleId),
        }),
        contributions: [],
      },
    };
  }

  if ("included" in record)
    return {
      kind: "module" as const,
      input: { ...record.options, contributions: [] },
    };

  const { on, dependencies = [], configures, ...metadata } = record.options;

  return {
    kind: "module" as const,
    input: {
      ...metadata,
      ...(configures && {
        categories: Arr.dedupe([
          configures.setting,
          ...(metadata.categories ?? []),
        ]),
        configurationValue: configures.value,
        ...(configures.defaultFor !== undefined && {
          configurationDefaults: configures.defaultFor,
        }),
      }),
      id: record.id,
      supportedOn: supportedOn(on),
      dependencies: dependencies.map(encodeDependency),
      contributions: [],
    },
  };
};

/** @internal */
export const publish = Effect.fnUntraced(function* <A, E, R, OE, OR>(
  id: string,
  options: BuildOptions<OE, OR>,
  declarations: Effect.Effect<A, E, R>,
) {
  yield* validateCatalogId(id).pipe(
    Effect.mapError((issues) => new CatalogBuildError({ issues })),
  );

  const records: Registry<BuildServices<R>> = {
    declarations: new Set(),
    included: new Set(),
  };

  yield* Effect.provideService(
    declarations,
    registry<BuildServices<R>, BuildServices<R>>(),
    records,
  );
  const root = yield* BuildRoot;

  const ordered =
    options.order === "declaration"
      ? Array.from(records.declarations)
      : Arr.sort(
          records.declarations,
          Order.mapInput(Order.String, (r: Registered) =>
            r.type === "target" ? "0/" + r.options.kind : "1/" + r.id,
          ),
        );

  const locations = yield* makeLocations(root).pipe(
    Effect.mapError((issues) => new CatalogBuildError({ issues })),
  );

  const located = yield* Effect.forEach(ordered, (record) =>
    locations.withinRoot(record.source).pipe(
      Effect.mapBoth({
        onSuccess: ({ display }) => ({ record, display }),
        onFailure: (reason) =>
          new CatalogBuildError({
            issues: [
              {
                subject: subjectOf(record),
                code: "invalid-options",
                sources: [record.source],
                message: "Definition source " + reason,
              },
            ],
          }),
      }),
    ),
  );

  const official = yield* validate(
    located.map(({ record, display }) => ({ ...record, source: display })),
    id,
    options,
  );

  const buildOptions: BuildCatalogOptions = {
    root,
    catalogId: id,
    ...(official && { official, requires: ["official"] as const }),
    finalizeScripts: options.finalizeScripts ?? "reject",
  };

  const entries = located.map(({ record, display }) => ({
    record,
    subject: subjectOf(record),
    source: display,
    ...metadataOf(record),
  }));

  // A malformed role also invalidates its v1 definition. Prefer a diagnostic
  // pointing to the inline edit that used it when one is available.
  for (const { record, subject, source } of entries) {
    if (record.type !== "module" || "included" in record) continue;
    const roles = packageRoles(record.options.dependencies ?? []);

    if (Array.from(roles.values()).every(validRole)) continue;

    const { failures } = yield* renderEdits(
      (record.options.contributions ?? []).filter(isInlineEdit),
      { subject, source, roles, locations },
      record.options.supportedRuntimes,
    );

    if (failures.length)
      return yield* new CatalogBuildError({
        issues: failures.map((f) => f.issue),
      });
  }

  yield* validateMetadata(entries, buildOptions).pipe(
    Effect.mapError((issues) => new CatalogBuildError({ issues })),
  );

  const generatedFailures = new Map<string, ReadonlyArray<FileFailure>>();

  const targets: Array<DefinitionGroup<TargetInput>> = [];
  const modules: Array<DefinitionGroup<ModuleInput>> = [];

  for (const entry of entries) {
    const { record, subject } = entry;
    const { source } = record;

    if ("included" in record) {
      if (record.type === "target")
        targets.push({ source, definitions: [record.options] });
      else modules.push({ source, definitions: [record.options] });
      continue;
    }

    const result = yield* renderEdits(
      record.options.contributions ?? [],
      {
        subject,
        source: entry.source,
        locations,
        roles: packageRoles(
          record.type === "module" ? (record.options.dependencies ?? []) : [],
        ),
      },
      record.options.supportedRuntimes,
    );

    const { contributions, failures } = result;
    const key = catalogIssueKey(subject);

    if (failures.length) generatedFailures.set(key, failures);

    if (entry.kind === "target")
      targets.push({
        source,
        definitions: [{ ...entry.input, contributions }],
      });
    else
      modules.push({
        source,
        definitions: [{ ...entry.input, contributions }],
      });
  }

  const catalog: CatalogInput = { targets, modules };

  return yield* buildCatalog(catalog, buildOptions, generatedFailures).pipe(
    Effect.mapError((issues) => new CatalogBuildError({ issues })),
  );
});
