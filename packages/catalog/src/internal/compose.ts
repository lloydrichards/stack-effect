import {
  CatalogFragment,
  CatalogDocument,
  type CatalogIssue,
  type CatalogIssueCode,
  CatalogIssueSubject,
  CatalogValidationError,
  type ModuleDefinition,
  type ModuleId,
  ModuleDependency,
  type ModuleDependencyTarget,
  type SupportedOn,
  type TargetKind,
  catalogIssueLabel,
  duplicates,
} from "@repo/domain/Catalog";
import {
  WorkspaceToolSetting,
  toWorkspaceToolValue,
} from "@repo/domain/StackConfig";
import { Array as Arr, Effect, Predicate, Schema } from "effect";
import type { ComposeOptions, FragmentSource } from "../Catalog";
import { dependencyTarget, supportedOnTargetKind } from "./definitionTargets";

type Fragment = CatalogFragment | CatalogDocument;

// The definition that owns an issue, and the fragment it came from.
type Owner = {
  subject: CatalogIssueSubject;
  fragment: number;
};

const fragmentIndex = (ids: ReadonlyArray<ReadonlyArray<string>>) =>
  new Map(
    ids
      .flatMap((fragmentIds, index) =>
        fragmentIds.map((id) => [id, index] as const),
      )
      .toReversed(),
  );

const composition = (
  decoded: ReadonlyArray<Fragment>,
  sources: ReadonlyArray<FragmentSource> | undefined,
) => {
  // Each definition keeps its own fragment, so a duplicate ID keeps its own source.
  const targetEntries = decoded.flatMap((fragment, index) =>
    fragment.targets.map((target) => ({ target, fragment: index })),
  );

  const moduleEntries = decoded.flatMap((fragment, index) =>
    fragment.modules.map((module) => ({ module, fragment: index })),
  );

  return {
    sources,
    targetEntries,
    moduleEntries,
    targetFragment: fragmentIndex(
      decoded.map((fragment) => fragment.targets.map((target) => target.kind)),
    ),
    moduleFragment: fragmentIndex(
      decoded.map((fragment) => fragment.modules.map((module) => module.id)),
    ),
    moduleById: new Map(
      moduleEntries.map(({ module }) => [module.id, module] as const),
    ),
  };
};

type Composition = ReturnType<typeof composition>;

const sourceLabel = (context: Composition, index: number | undefined) =>
  index === undefined
    ? ""
    : (context.sources?.[index]?.name ?? `fragment ${index}`);

/** Whether a definition from `owner` may reference one from `referenced`. */
const canReference = (
  context: Composition,
  owner: number,
  referenced: number | undefined,
) =>
  context.sources === undefined ||
  referenced === undefined ||
  owner === referenced ||
  (context.sources[owner]?.requires ?? []).includes(
    sourceLabel(context, referenced),
  );

const issue = (
  owner: Owner,
  code: CatalogIssueCode,
  message: string,
): CatalogIssue => ({
  subject: owner.subject,
  code,
  message,
  fragment: owner.fragment,
});

const sourced = (context: Composition, located: CatalogIssue): CatalogIssue =>
  context.sources === undefined
    ? located
    : {
        ...located,
        message: `Source ${sourceLabel(context, located.fragment)}: ${located.message}`,
      };

const sourceIssues = (
  sources: ReadonlyArray<FragmentSource>,
): ReadonlyArray<CatalogIssue> =>
  sources.flatMap((source, index) =>
    source.requires.flatMap((name): ReadonlyArray<CatalogIssue> => {
      if (name === source.name)
        return [
          {
            subject: CatalogIssueSubject.cases.document.make({}),
            code: "invalid-shape",
            message: `Source ${source.name} cannot require itself`,
            fragment: index,
          },
        ];

      if (sources.some((other) => other.name === name)) return [];

      return [
        {
          subject: CatalogIssueSubject.cases.document.make({}),
          code: "missing-source",
          message: `Source ${source.name} requires the ${name} catalog, which is not selected; select it with --catalog ${name}`,
          fragment: index,
        },
      ];
    }),
  );

const inSources = (context: Composition, fragments: ReadonlyArray<number>) =>
  context.sources === undefined
    ? ""
    : ` in sources ${Arr.dedupe(fragments.map((index) => sourceLabel(context, index))).join(" and ")}`;

const duplicateIssues = (context: Composition): ReadonlyArray<CatalogIssue> => [
  ...duplicates(context.targetEntries.map(({ target }) => target.kind)).map(
    (kind): CatalogIssue => ({
      subject: CatalogIssueSubject.cases.target.make({ kind }),
      code: "duplicate-id",
      message: `Duplicate target kind ${kind}${inSources(
        context,
        context.targetEntries
          .filter(({ target }) => target.kind === kind)
          .map(({ fragment }) => fragment),
      )}`,
    }),
  ),
  ...duplicates(context.moduleEntries.map(({ module }) => module.id)).map(
    (id): CatalogIssue => ({
      subject: CatalogIssueSubject.cases.module.make({ id }),
      code: "duplicate-id",
      message: `Duplicate module ID ${id}${inSources(
        context,
        context.moduleEntries
          .filter(({ module }) => module.id === id)
          .map(({ fragment }) => fragment),
      )}`,
    }),
  ),
];

const undeclaredIssues = (
  context: Composition,
  owner: Owner,
  referenced: number | undefined,
  description: string,
): ReadonlyArray<CatalogIssue> =>
  canReference(context, owner.fragment, referenced)
    ? []
    : [
        issue(
          owner,
          "undeclared-reference",
          `${catalogIssueLabel(owner.subject)} references ${description} from source ${sourceLabel(context, referenced)} without declaring requires: ["${sourceLabel(context, referenced)}"]`,
        ),
      ];

const targetReferenceIssues = (
  context: Composition,
  owner: Owner,
  kind: string,
): ReadonlyArray<CatalogIssue> => [
  ...(context.targetFragment.has(kind)
    ? []
    : [
        issue(
          owner,
          "missing-reference",
          `${catalogIssueLabel(owner.subject)} references missing target ${kind}`,
        ),
      ]),
  ...undeclaredIssues(
    context,
    owner,
    context.targetFragment.get(kind),
    `target ${kind}`,
  ),
];

const moduleReferenceIssues = (
  context: Composition,
  owner: Owner,
  id: ModuleId,
): ReadonlyArray<CatalogIssue> => [
  ...(context.moduleById.has(id)
    ? []
    : [
        issue(
          owner,
          "missing-reference",
          `${catalogIssueLabel(owner.subject)} references missing module ${id}`,
        ),
      ]),
  ...undeclaredIssues(
    context,
    owner,
    context.moduleFragment.get(id),
    `module ${id}`,
  ),
];

const supportsKind = (module: ModuleDefinition, kind: string) =>
  module.supportedOn.some(
    (rule) => Predicate.isTagged(rule, "kind") && rule.kind === kind,
  );

const targetIssues = (
  context: Composition,
  entry: Composition["targetEntries"][number],
): ReadonlyArray<CatalogIssue> => {
  const { target } = entry;

  const owner: Owner = {
    subject: CatalogIssueSubject.cases.target.make({ kind: target.kind }),
    fragment: entry.fragment,
  };

  return [
    ...(target.contributions.some(({ forEach }) => forEach !== undefined)
      ? [
          issue(
            owner,
            "invalid-shape",
            `Target ${target.kind} repeats a contribution with forEach; only module contributions can`,
          ),
        ]
      : []),
    ...(target.requiredModules ?? []).flatMap((id) => {
      const required = context.moduleById.get(id);

      return [
        ...moduleReferenceIssues(context, owner, id),
        ...(required && !supportsKind(required, target.kind)
          ? [
              issue(
                owner,
                "unsupported-target",
                `Target ${target.kind} requires module ${id} on another target`,
              ),
            ]
          : []),
      ];
    }),
  ];
};

const defaultNameFor = (context: Composition, kind: TargetKind) =>
  context.targetEntries.find(({ target }) => target.kind === kind)?.target
    .defaultName;

const ruleCoveredBy = (
  context: Composition,
  rule: SupportedOn,
  other: SupportedOn,
): boolean => {
  const kind = supportedOnTargetKind(rule);

  if (kind !== supportedOnTargetKind(other)) return false;

  if (Predicate.isTagged(other, "kind") || kind === "workspace") return true;

  if (Predicate.isTagged(rule, "kind")) return false;

  return rule.identity.matches(other, defaultNameFor(context, kind));
};

const dependencySupportedOn = (
  context: Composition,
  module: ModuleDefinition,
  target: ModuleDependencyTarget,
  supportedOn: ReadonlyArray<SupportedOn>,
) =>
  target === "self"
    ? module.supportedOn.every((parent) =>
        supportedOn.some((rule) => ruleCoveredBy(context, parent, rule)),
      )
    : supportedOn.some((rule) =>
        target.matches(rule, defaultNameFor(context, target.kind)),
      );

const requiredModuleIssues = (
  context: Composition,
  owner: Owner,
  module: ModuleDefinition,
  dependency: Extract<ModuleDependency, { _tag: "required-module" }>,
): ReadonlyArray<CatalogIssue> => {
  const required = context.moduleById.get(dependency.moduleId);

  return [
    ...moduleReferenceIssues(context, owner, dependency.moduleId),
    ...(required &&
    !dependencySupportedOn(
      context,
      module,
      dependency.target,
      required.supportedOn,
    )
      ? [
          issue(
            owner,
            "unsupported-target",
            `Module ${module.id} requires ${dependency.moduleId} on an unsupported target`,
          ),
        ]
      : []),
  ];
};

const capabilityIssues = (
  context: Composition,
  owner: Owner,
  module: ModuleDefinition,
  dependency: Extract<ModuleDependency, { _tag: "required-capability" }>,
): ReadonlyArray<CatalogIssue> => {
  const supportedOn = context.moduleEntries
    .filter(
      (candidate) =>
        candidate.module.provides?.includes(dependency.capability) &&
        canReference(context, owner.fragment, candidate.fragment),
    )
    .flatMap((candidate) => candidate.module.supportedOn);

  return dependencySupportedOn(context, module, dependency.target, supportedOn)
    ? []
    : [
        issue(
          owner,
          "unavailable-capability",
          `Module ${module.id} requires unavailable capability ${dependency.capability}`,
        ),
      ];
};

const sameDependencyTarget = (
  left: ModuleDependency,
  right: ModuleDependency,
) => {
  const a = dependencyTarget(left);
  const b = dependencyTarget(right);

  return a === "self" || b === "self"
    ? a === b
    : a.kind === b.kind && a.name === b.name;
};

const bindingModuleOf = (dependency: ModuleDependency) =>
  Predicate.isTagged(dependency, "required-module")
    ? dependency.bindingModule
    : undefined;

const fromModuleOf = (dependency: ModuleDependency) =>
  Predicate.isTagged(dependency, "required-target")
    ? dependency.fromModule
    : undefined;

const connectedTargetIssues = (
  context: Composition,
  owner: Owner,
  module: ModuleDefinition,
  dependency: Extract<ModuleDependency, { _tag: "required-target" }>,
): ReadonlyArray<CatalogIssue> => {
  const { fromModule, identity, role } = dependency;

  if (fromModule === undefined)
    return dependency.cardinality === undefined
      ? []
      : [
          issue(
            owner,
            "invalid-shape",
            `Module ${module.id} sets a cardinality on a target dependency without fromModule`,
          ),
        ];
  const source = context.moduleById.get(fromModule);

  return [
    ...moduleReferenceIssues(context, owner, fromModule),
    ...(role !== undefined &&
    source?.supportedOn.some(
      (rule) => supportedOnTargetKind(rule) === identity.kind,
    ) &&
    source.dependencies.some(
      (required) =>
        Predicate.isTagged(required, "required-module") &&
        required.moduleId === module.id,
    )
      ? []
      : [
          issue(
            owner,
            "invalid-shape",
            `Module ${module.id} must name a role and get its connected ${identity.kind} target from a module that requires it`,
          ),
        ]),
  ];
};

const dependencyIssues = (
  context: Composition,
  owner: Owner,
  module: ModuleDefinition,
): ReadonlyArray<CatalogIssue> =>
  module.dependencies.flatMap((dependency, index) => {
    const reference = dependencyTarget(dependency);
    const role = dependency.role;
    const bindingModule = bindingModuleOf(dependency);

    const inconsistentRole =
      role !== undefined &&
      module.dependencies
        .slice(0, index)
        .some(
          (other) =>
            other.role === role &&
            (!sameDependencyTarget(dependency, other) ||
              bindingModuleOf(other) !== bindingModule ||
              fromModuleOf(other) !== fromModuleOf(dependency)),
        );

    const invalidBindingModule =
      bindingModule !== undefined &&
      (role === undefined ||
        bindingModule === module.id ||
        !module.dependencies.some(
          (other) =>
            Predicate.isTagged(other, "required-module") &&
            other.target === "self" &&
            other.moduleId === bindingModule,
        ) ||
        !context.moduleById
          .get(bindingModule)
          ?.dependencies.some(
            (other) =>
              other.role === role &&
              bindingModuleOf(other) === undefined &&
              sameDependencyTarget(dependency, other),
          ));

    return [
      ...(inconsistentRole
        ? [
            issue(
              owner,
              "invalid-shape",
              `Module ${module.id} gives dependency role ${role} different default targets or binding modules`,
            ),
          ]
        : []),
      ...(invalidBindingModule
        ? [
            issue(
              owner,
              "invalid-shape",
              `Module ${module.id} must require ${bindingModule} on self and share its role and default target directly`,
            ),
          ]
        : []),
      ...(reference === "self"
        ? []
        : targetReferenceIssues(context, owner, reference.kind)),
      ...ModuleDependency.match(dependency, {
        "required-target": (required) =>
          connectedTargetIssues(context, owner, module, required),
        "required-module": (required) =>
          requiredModuleIssues(context, owner, module, required),
        "required-capability": (required) =>
          capabilityIssues(context, owner, module, required),
      }),
    ];
  });

const forEachIssues = (
  owner: Owner,
  module: ModuleDefinition,
): ReadonlyArray<CatalogIssue> => [
  // A literal field would be composed once per connection with different values.
  ...(module.contributions.some(
    (contribution) =>
      Predicate.isTagged(contribution, "ts-object-field") &&
      contribution.forEach !== undefined &&
      !contribution.field.includes("{{stack:connectionIdentifier}}"),
  )
    ? [
        issue(
          owner,
          "invalid-shape",
          `Module ${module.id} repeats a ts-object-field whose field does not use {{stack:connectionIdentifier}}`,
        ),
      ]
    : []),
  ...Arr.dedupe(
    module.contributions.flatMap(({ forEach }) =>
      forEach === undefined ? [] : [forEach],
    ),
  ).flatMap((role) =>
    module.dependencies.some(
      (dependency) =>
        Predicate.isTagged(dependency, "required-target") &&
        dependency.role === role &&
        dependency.cardinality === "many",
    )
      ? []
      : [
          issue(
            owner,
            "invalid-shape",
            `Module ${module.id} repeats contributions for role ${role}, which is not a target dependency with cardinality many`,
          ),
        ],
  ),
];

const implicationIssues = (
  context: Composition,
  owner: Owner,
  module: ModuleDefinition,
): ReadonlyArray<CatalogIssue> =>
  (module.implies ?? []).flatMap((implication) => {
    const implied = context.moduleById.get(implication.moduleId);

    return [
      ...targetReferenceIssues(context, owner, implication.targetKind),
      ...moduleReferenceIssues(context, owner, implication.moduleId),
      ...(implied && !supportsKind(implied, implication.targetKind)
        ? [
            issue(
              owner,
              "unsupported-target",
              `Module ${module.id} implies ${implication.moduleId} on an unsupported target`,
            ),
          ]
        : []),
    ];
  });

const childIssues = (
  context: Composition,
  owner: Owner,
  module: ModuleDefinition,
): ReadonlyArray<CatalogIssue> =>
  (module.children ?? []).flatMap((child) => {
    const definition = context.moduleById.get(child.moduleId);

    const matchesParentRule = (rule: SupportedOn) =>
      definition?.supportedOn.some(
        (other) =>
          ruleCoveredBy(context, rule, other) ||
          (child.requirement === "optional" &&
            ruleCoveredBy(context, other, rule)),
      );

    const supported =
      child.requirement === "required"
        ? module.supportedOn.every(matchesParentRule)
        : module.supportedOn.some(matchesParentRule);

    return [
      ...moduleReferenceIssues(context, owner, child.moduleId),
      ...(definition && !supported
        ? [
            issue(
              owner,
              "unsupported-target",
              child.requirement === "required"
                ? `Module ${module.id} has required child ${child.moduleId} that does not support all of its targets`
                : `Module ${module.id} has child ${child.moduleId} on another target`,
            ),
          ]
        : []),
    ];
  });

const conflictIssues = (
  context: Composition,
  owner: Owner,
  module: ModuleDefinition,
): ReadonlyArray<CatalogIssue> =>
  (module.conflictsWith ?? []).flatMap((conflict) => {
    const conflictFragment = context.moduleFragment.get(conflict);

    // Conflicts are symmetric, and another source cannot edit its side.
    if (
      context.sources !== undefined &&
      conflictFragment !== undefined &&
      conflictFragment !== owner.fragment
    )
      return [
        issue(
          owner,
          "cross-source-conflict",
          `Module ${module.id} conflicts with ${conflict} from source ${sourceLabel(context, conflictFragment)}; conflicts must stay within one source`,
        ),
      ];
    const other = context.moduleById.get(conflict);

    return [
      ...moduleReferenceIssues(context, owner, conflict),
      ...(other && !other.conflictsWith?.includes(module.id)
        ? [
            issue(
              owner,
              "asymmetric-conflict",
              `Module ${module.id} has asymmetric conflict with ${conflict}`,
            ),
          ]
        : []),
    ];
  });

const projectDatabaseIssues = (
  context: Composition,
  owner: Owner,
  module: ModuleDefinition,
): ReadonlyArray<CatalogIssue> => {
  const option = module.projectDatabase;

  if (!option) return [];
  const defaultName = defaultNameFor(context, option.target.kind);

  return [
    ...targetReferenceIssues(context, owner, option.target.kind),
    ...(option.target.kind === "workspace" ||
    !module.provides?.includes(option.capability) ||
    !module.supportedOn.some((rule) => option.target.matches(rule, defaultName))
      ? [
          issue(
            owner,
            "invalid-shape",
            `Module ${module.id} must provide its project database capability on the declared non-workspace target`,
          ),
        ]
      : []),
  ];
};

const isToolSetting = Schema.is(WorkspaceToolSetting);

const isWorkspaceOption = (module: ModuleDefinition) =>
  module.supportedOn.some(
    (rule) => supportedOnTargetKind(rule) === "workspace",
  );

const toolingIssues = (
  context: Composition,
  owner: Owner,
  module: ModuleDefinition,
): ReadonlyArray<CatalogIssue> => {
  if (!isWorkspaceOption(module)) return [];

  return context.moduleEntries.flatMap(({ module: other }) => {
    if (other.id >= module.id || !isWorkspaceOption(other)) return [];

    const categories = Arr.intersection(
      module.categories ?? [],
      other.categories ?? [],
    ).filter(isToolSetting);

    if (categories.length === 0) return [];

    const runtimes = Arr.intersection(
      module.configurationDefaults ?? [],
      other.configurationDefaults ?? [],
    );

    const choices = `Modules ${other.id} and ${module.id}`;
    const settings = categories.join(", ");

    if (runtimes.length)
      return [
        issue(
          owner,
          "invalid-shape",
          `${choices} both claim the ${settings} default for ${runtimes.join(", ")}`,
        ),
      ];

    const value = module.configurationValue ?? toWorkspaceToolValue(module.id);

    return value ===
      (other.configurationValue ?? toWorkspaceToolValue(other.id))
      ? [
          issue(
            owner,
            "invalid-shape",
            `${choices} both offer ${value} for ${settings}`,
          ),
        ]
      : [];
  });
};

const moduleIssues = (
  context: Composition,
  entry: Composition["moduleEntries"][number],
): ReadonlyArray<CatalogIssue> => {
  const { module } = entry;

  const owner: Owner = {
    subject: CatalogIssueSubject.cases.module.make({ id: module.id }),
    fragment: entry.fragment,
  };

  return [
    ...module.supportedOn.flatMap((rule) =>
      targetReferenceIssues(context, owner, supportedOnTargetKind(rule)),
    ),
    ...toolingIssues(context, owner, module),
    ...projectDatabaseIssues(context, owner, module),
    ...dependencyIssues(context, owner, module),
    ...forEachIssues(owner, module),
    ...implicationIssues(context, owner, module),
    ...childIssues(context, owner, module),
    ...conflictIssues(context, owner, module),
  ];
};

const finalizeScriptIssues = (
  decoded: ReadonlyArray<Fragment>,
  options: ComposeOptions,
): ReadonlyArray<CatalogIssue> =>
  options.allowFinalizeScripts
    ? []
    : decoded.flatMap((fragment, index): ReadonlyArray<CatalogIssue> =>
        index === options.trustedFragmentIndex
          ? []
          : [
              ...fragment.targets
                .filter((target) => target.scripts?.length)
                .map((target): CatalogIssue => ({
                  subject: CatalogIssueSubject.cases.target.make({
                    kind: target.kind,
                  }),
                  code: "finalize-script",
                  message: `Fragment ${index} target ${target.kind} contains Finalize scripts`,
                  fragment: index,
                })),
              ...fragment.modules
                .filter((module) => module.scripts?.length)
                .map((module): CatalogIssue => ({
                  subject: CatalogIssueSubject.cases.module.make({
                    id: module.id,
                  }),
                  code: "finalize-script",
                  message: `Fragment ${index} module ${module.id} contains Finalize scripts`,
                  fragment: index,
                })),
            ],
      );

const origins = (
  context: Composition,
  sources: ReadonlyArray<FragmentSource>,
) => ({
  targets: new Map(
    [...context.targetFragment].map(([kind, index]) => [
      kind,
      sourceLabel(context, index),
    ]),
  ),
  modules: new Map(
    [...context.moduleFragment].map(([id, index]) => [
      id,
      sourceLabel(context, index),
    ]),
  ),
  requires: new Map(sources.map((source) => [source.name, source.requires])),
});

/** @internal */
export const compose = Effect.fn("Catalog.compose")(function* (
  fragments: ReadonlyArray<unknown>,
  options: ComposeOptions = {},
) {
  const decoded = yield* Effect.forEach(fragments, (fragment, index) =>
    Schema.decodeUnknownEffect(
      Schema.Union([CatalogFragment, CatalogDocument]),
    )(fragment, { onExcessProperty: "error" }).pipe(
      Effect.mapError(
        (error) =>
          new CatalogValidationError({
            details: [
              {
                subject: CatalogIssueSubject.cases.document.make({}),
                code: "invalid-shape",
                message: `Fragment ${index}: ${error.message}`,
                fragment: index,
              },
            ],
          }),
      ),
    ),
  );

  const { sources } = options;

  // Dependencies between sources are checked first: a missing source would
  // otherwise surface as a cascade of missing references.
  const unresolvedSources = sourceIssues(sources ?? []);

  if (unresolvedSources.length > 0)
    return yield* new CatalogValidationError({ details: unresolvedSources });

  const context = composition(decoded, sources);

  const issues = [
    ...duplicateIssues(context),
    ...[
      ...context.targetEntries.flatMap((entry) => targetIssues(context, entry)),
      ...context.moduleEntries.flatMap((entry) => moduleIssues(context, entry)),
    ].map((located) => sourced(context, located)),
    ...finalizeScriptIssues(decoded, options),
  ];

  if (issues.length > 0)
    return yield* new CatalogValidationError({ details: issues });

  return {
    targets: context.targetEntries.map(({ target }) => target),
    modules: context.moduleEntries.map(({ module }) => module),
    origins: sources === undefined ? undefined : origins(context, sources),
  };
});
