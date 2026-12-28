import { assert, it } from "@effect/vitest";
import {
  CatalogReader,
  compose,
  workspaceToolDefault,
} from "@repo/catalog/Catalog";
import {
  type CatalogIssueSubject,
  ModuleCapability,
  ModuleId,
  TargetIdentity,
  TargetKind,
  type SupportedOn,
  type ModuleDefinition,
} from "@repo/domain/Catalog";
import { Effect, Graph, Option, Order, Predicate, Result } from "effect";
import { testCatalog } from "./fixtures/testCatalog";

const extraModule: ModuleDefinition = {
  id: ModuleId.make("workspace-extra-example"),
  title: "Extra example",
  description: "A contributed file",
  supportedOn: [{ _tag: "kind", kind: TargetKind.make("workspace") }],
  dependencies: [],
  contributions: [{ _tag: "file", path: "extra.txt", contents: "extra\n" }],
};

it.effect(
  "reports both owners of a workspace default across composed fragments",
  Effect.fnUntraced(function* () {
    const first = {
      ...extraModule,
      id: "check-code",
      categories: ["lint", "quality"],
      configurationValue: "check",
      configurationDefaults: ["bun"],
    };

    const second = {
      ...extraModule,
      id: "lint-strict",
      supportedOn: [
        { _tag: "identity", identity: { kind: "workspace", name: "" } },
      ],
      categories: ["lint", "style"],
      configurationValue: "strict",
      configurationDefaults: ["bun"],
    };

    const error = yield* Effect.flip(
      compose([
        { targets: testCatalog.targets, modules: [first] },
        { targets: [], modules: [second] },
      ]),
    );

    for (const part of ["check-code", "lint-strict", "lint", "bun"])
      assert.include(error.message, part);
  }),
);

it.effect(
  "rejects a tool value shared by a legacy module and an explicit alias",
  Effect.fnUntraced(function* () {
    const check = { ...extraModule, id: "check", categories: ["lint"] };
    const alias = { ...check, id: "lint-strict", configurationValue: "check" };

    const error = yield* Effect.flip(
      compose([{ targets: testCatalog.targets, modules: [check, alias] }]),
    );

    assert.include(
      error.message,
      "Modules check and lint-strict both offer check for lint",
    );
  }),
);

it.effect(
  "uses a catalog default only on a runtime supported by its module",
  Effect.fnUntraced(function* () {
    const tool = {
      ...extraModule,
      categories: ["lint"],
      configurationValue: "check",
      supportedRuntimes: ["node"],
      configurationDefaults: ["bun", "node"],
    };

    const reader = yield* CatalogReader.makeFromFragments([
      { targets: testCatalog.targets, modules: [tool] },
    ]);

    assert.isUndefined(workspaceToolDefault(reader, "bun", "lint", "oxlint"));
    assert.equal(
      workspaceToolDefault(reader, "node", "lint", "oxlint"),
      "check",
    );
  }),
);

it.effect(
  "projects the same support for both spellings of the default app",
  () => {
    const kind = TargetKind.make("server");
    const blank = new TargetIdentity({ kind, name: "" });
    const named = new TargetIdentity({ kind, name: "api" });

    const defaultModule = {
      ...extraModule,
      id: ModuleId.make("server-default-extra"),
      supportedOn: [{ _tag: "identity" as const, identity: blank }],
      provides: [ModuleCapability.make("extra")],
    };

    const childModule: ModuleDefinition = {
      ...extraModule,
      id: ModuleId.make("server-default-child"),
      supportedOn: [{ _tag: "identity", identity: named }],
    };

    const referenceModule: ModuleDefinition = {
      ...extraModule,
      dependencies: [
        { _tag: "required-target", identity: named },
        { _tag: "required-module", target: named, moduleId: defaultModule.id },
        {
          _tag: "required-capability",
          target: named,
          capability: ModuleCapability.make("extra"),
        },
      ],
    };

    return Effect.gen(function* () {
      const reader = yield* CatalogReader;

      const workspace = new TargetIdentity({
        kind: TargetKind.make("workspace"),
        name: "demo",
      });

      const catalog = yield* reader.toBuilderCatalog([workspace, named]);

      const modulesFor = (name: string) =>
        catalog.targetModules
          .find(({ owner }) => owner.kind === kind && owner.name === name)
          ?.modules.map(({ id }) => id);

      assert.sameMembers(modulesFor("") ?? [], [
        defaultModule.id,
        childModule.id,
      ]);
      assert.sameMembers(modulesFor("api") ?? [], [
        defaultModule.id,
        childModule.id,
      ]);
    }).pipe(
      Effect.provide(
        CatalogReader.fromFragments([
          {
            targets: [
              {
                kind: TargetKind.make("workspace"),
                title: "Workspace",
                description: "Root",
                contributions: [],
              },
              {
                kind,
                title: "Server",
                description: "Server",
                defaultName: "api",
                contributions: [],
              },
            ],
            modules: [
              {
                ...defaultModule,
                children: [
                  { moduleId: childModule.id, requirement: "optional" },
                ],
              },
              childModule,
              referenceModule,
            ],
          },
        ]),
      ),
    );
  },
);

it.effect(
  "requires children to support the canonical target of their parent",
  () =>
    Effect.gen(function* () {
      const kind = TargetKind.make("server");
      const blank = new TargetIdentity({ kind, name: "" });
      const named = new TargetIdentity({ kind, name: "api" });
      const other = new TargetIdentity({ kind, name: "other" });
      const workspace = TargetKind.make("workspace");
      const childId = ModuleId.make("coverage-child");

      const targets = [
        ...testCatalog.targets,
        {
          kind,
          defaultName: "api",
          title: "Server",
          description: "Server",
          contributions: [],
        },
      ];

      const identityRule = (identity: TargetIdentity): SupportedOn => ({
        _tag: "identity",
        identity,
      });

      const composeChildren = (parent: SupportedOn, child: SupportedOn) =>
        compose([
          {
            targets,
            modules: [
              {
                ...extraModule,
                id: ModuleId.make("coverage-parent"),
                supportedOn: [parent],
                children: [{ moduleId: childId, requirement: "required" }],
              },
              {
                ...extraModule,
                id: childId,
                supportedOn: [child],
              },
            ],
          },
        ]);

      const failure = yield* Effect.flip(
        composeChildren(identityRule(other), identityRule(blank)),
      );

      assert.strictEqual(failure.details[0]?.code, "unsupported-target");
      yield* composeChildren(identityRule(named), identityRule(blank));
      yield* composeChildren(identityRule(blank), identityRule(named));
      yield* composeChildren(
        { _tag: "kind", kind: workspace },
        identityRule(new TargetIdentity({ kind: workspace, name: "example" })),
      );
    }),
);

it.effect(
  "should expose dependency edges and owner-specific Builder choices for a composed extension",
  () => {
    const kind = TargetKind.make("package");
    const api = new TargetIdentity({ kind, name: "api" });
    const sdk = new TargetIdentity({ kind, name: "sdk" });

    const parent: ModuleDefinition = {
      ...extraModule,
      id: ModuleId.make("package-extra"),
      supportedOn: [{ _tag: "kind", kind }],
      implies: [
        {
          targetKind: TargetKind.make("workspace"),
          moduleId: ModuleId.make("workspace-quality-oxlint"),
        },
      ],
      children: [
        {
          moduleId: ModuleId.make("package-api-extra"),
          requirement: "optional",
        },
      ],
    };

    const child: ModuleDefinition = {
      ...extraModule,
      id: ModuleId.make("package-api-extra"),
      supportedOn: [{ _tag: "identity", identity: api }],
    };

    return Effect.gen(function* () {
      const reader = yield* CatalogReader;
      const graph = reader.toGraph;

      const docs = Graph.findNode(
        graph,
        (node) =>
          Predicate.isTagged(node, "module") &&
          node.definition.id === "workspace-api-docs",
      );

      const contracts = Graph.findNode(
        graph,
        (node) =>
          Predicate.isTagged(node, "module") &&
          node.definition.id === "domain-api-contracts",
      );

      assert(Option.isSome(docs));
      assert(Option.isSome(contracts));
      assert.deepInclude(Array.from(Graph.values(Graph.edges(graph))), {
        source: docs.value,
        target: contracts.value,
        data: "requiredModule",
      });

      const builder = yield* reader.toBuilderCatalog([api, sdk]);

      assert.sameMembers(
        builder.targets.map(({ kind }) => kind),
        testCatalog.targets.map(({ kind }) => kind),
      );
      assert.sameDeepMembers(
        builder.targetModules.map(({ owner, modules }) => ({
          name: owner.name,
          modules: modules.map(({ id }) => String(id)).toSorted(Order.String),
          availableChildren: modules
            .find(({ id }) => id === parent.id)
            ?.children.map(({ moduleId }) => moduleId),
        })),
        [
          {
            name: "api",
            modules: [
              "domain-api-contracts",
              "package-api-extra",
              "package-extra",
            ],
            availableChildren: [child.id],
          },
          {
            name: "sdk",
            modules: ["domain-api-contracts", "package-extra"],
            availableChildren: [],
          },
          {
            name: "workspace",
            modules: [
              "workspace-api-docs",
              "workspace-quality-biome",
              "workspace-quality-oxlint",
            ],
            availableChildren: undefined,
          },
          {
            name: "domain",
            modules: ["domain-api-contracts", "package-extra"],
            availableChildren: [],
          },
        ],
      );
    }).pipe(
      Effect.provide(
        CatalogReader.fromFragments([
          testCatalog,
          { targets: [], modules: [parent, child] },
        ]),
      ),
    );
  },
);

it.effect(
  "should fail with duplicate-id naming the module when two fragments define the same module ID",
  () =>
    Effect.gen(function* () {
      const failure = yield* Effect.flip(
        compose(
          [testCatalog, { targets: [], modules: [testCatalog.modules[0]] }],
          {
            trustedFragmentIndex: 0,
          },
        ),
      );

      assert.deepStrictEqual(
        failure.details.map(({ subject, code }) => ({ subject, code })),
        [
          {
            subject: { _tag: "module", id: "workspace-quality-oxlint" },
            code: "duplicate-id",
          },
        ],
      );
      assert.strictEqual(failure._tag, "CatalogValidationError");
    }),
);

it.effect(
  "should fail with missing-reference when a module is supported on a target no fragment defines",
  () =>
    Effect.gen(function* () {
      const failure = yield* Effect.flip(
        compose([{ targets: [], modules: [extraModule] }]),
      );

      assert.match(failure.message, /missing target workspace/);
      assert.deepStrictEqual(failure.details[0]?.subject, {
        _tag: "module",
        id: "workspace-extra-example",
      });
      assert.strictEqual(failure.details[0]?.code, "missing-reference");
    }),
);

it.effect(
  "should fail naming the target when two fragments define the same target kind",
  () =>
    Effect.gen(function* () {
      const failure = yield* Effect.flip(
        compose(
          [testCatalog, { targets: [testCatalog.targets[0]], modules: [] }],
          { trustedFragmentIndex: 0 },
        ),
      );

      assert.strictEqual(failure.details[0]?.code, "duplicate-id");
      assert.deepStrictEqual(failure.details[0]?.subject, {
        _tag: "target",
        kind: "workspace",
      });
    }),
);

it.effect(
  "should name every missing graph reference when a module references absent modules and capabilities",
  () =>
    Effect.gen(function* () {
      const target = new TargetIdentity({
        kind: TargetKind.make("workspace"),
        name: "root",
      });

      const invalid: ModuleDefinition = {
        ...extraModule,
        dependencies: [
          {
            _tag: "required-module",
            target,
            moduleId: ModuleId.make("missing-module"),
          },
          {
            _tag: "required-capability",
            target,
            capability: ModuleCapability.make("missing-capability"),
          },
        ],
        implies: [
          {
            targetKind: TargetKind.make("workspace"),
            moduleId: ModuleId.make("missing-implied"),
          },
        ],
        children: [
          { moduleId: ModuleId.make("missing-child"), requirement: "required" },
        ],
        conflictsWith: [ModuleId.make("missing-conflict")],
      };

      const failure = yield* Effect.flip(
        compose([testCatalog, { targets: [], modules: [invalid] }], {
          trustedFragmentIndex: 0,
        }),
      );

      for (const missing of [
        "missing-module",
        "missing-capability",
        "missing-implied",
        "missing-child",
        "missing-conflict",
      ]) {
        assert.include(failure.message, missing);
      }
    }),
);

it.effect(
  "should fail with unsupported-target and asymmetric-conflict when a module references the wrong target and conflicts one-sidedly",
  () =>
    Effect.gen(function* () {
      const packageKind = TargetKind.make("package");

      const compatibleTarget = new TargetIdentity({
        kind: packageKind,
        name: "domain",
      });

      const workspaceTarget = new TargetIdentity({
        kind: TargetKind.make("workspace"),
        name: "root",
      });

      const requiredId = ModuleId.make("domain-api-contracts");

      const fragment = {
        ...testCatalog,
        modules: testCatalog.modules.map((module): ModuleDefinition =>
          module.id === requiredId
            ? {
                ...module,
                supportedOn: [
                  ...module.supportedOn,
                  {
                    _tag: "identity",
                    identity: new TargetIdentity({
                      kind: packageKind,
                      name: "sdk",
                    }),
                  },
                ],
              }
            : module,
        ),
      };

      const compatible: ModuleDefinition = {
        ...extraModule,
        dependencies: [
          { _tag: "required-target", identity: compatibleTarget },
          {
            _tag: "required-module",
            target: compatibleTarget,
            moduleId: requiredId,
          },
        ],
      };

      yield* compose([fragment, { targets: [], modules: [compatible] }]);

      for (const peerId of ["workspace-api-docs", "workspace-quality-oxlint"]) {
        const invalid: ModuleDefinition = {
          ...compatible,
          dependencies: [
            {
              _tag: "required-module",
              target: workspaceTarget,
              moduleId: requiredId,
            },
          ],
          conflictsWith: [ModuleId.make(peerId)],
        };

        const failure = yield* Effect.flip(
          compose([fragment, { targets: [], modules: [invalid] }]),
        );

        assert.deepStrictEqual(
          failure.details.map(({ subject, code }) => ({ subject, code })),
          [
            {
              subject: { _tag: "module", id: "workspace-extra-example" },
              code: "unsupported-target",
            },
            {
              subject: { _tag: "module", id: "workspace-extra-example" },
              code: "asymmetric-conflict",
            },
          ],
        );
      }
    }),
);

const script = { label: "run", command: "echo run" };

const workspaceTarget = testCatalog.targets.find(
  (target) => target.kind === "workspace",
);

type ScriptedSubject = {
  readonly subject: CatalogIssueSubject;
  readonly label: string;
  /** The scripted fragment first, then a fragment that completes the catalog. */
  readonly fragments: readonly [unknown, unknown];
  readonly scriptCount: (
    catalog: Effect.Success<ReturnType<typeof compose>>,
  ) => number | undefined;
};

const scriptedModule: ScriptedSubject = {
  subject: { _tag: "module", id: extraModule.id },
  label: `module ${extraModule.id}`,
  fragments: [
    { targets: [], modules: [{ ...extraModule, scripts: [script] }] },
    { targets: [workspaceTarget], modules: [] },
  ],
  scriptCount: (catalog) =>
    catalog.modules.find((module) => module.id === extraModule.id)?.scripts
      ?.length,
};

const scriptedTarget: ScriptedSubject = {
  subject: { _tag: "target", kind: TargetKind.make("workspace") },
  label: "target workspace",
  fragments: [
    { targets: [{ ...workspaceTarget, scripts: [script] }], modules: [] },
    { targets: [], modules: [] },
  ],
  scriptCount: (catalog) =>
    catalog.targets.find((target) => target.kind === "workspace")?.scripts
      ?.length,
};

const trustCases = [scriptedModule, scriptedTarget].flatMap((scripted) => [
  {
    scripted,
    kind: scripted.subject._tag,
    outcome: "reject",
    trust: "untrusted",
    options: {},
  },
  {
    scripted,
    kind: scripted.subject._tag,
    outcome: "reject",
    trust: "not the trusted index",
    options: { trustedFragmentIndex: 1 },
  },
  {
    scripted,
    kind: scripted.subject._tag,
    outcome: "accept",
    trust: "the trusted index",
    options: { trustedFragmentIndex: 0 },
  },
]);

it.effect.each(trustCases)(
  "should $outcome Finalize scripts on a $kind when its fragment is $trust",
  ({ scripted, outcome, options }) =>
    Effect.gen(function* () {
      const result = yield* Effect.result(compose(scripted.fragments, options));
      assert.deepStrictEqual(
        Result.match(result, {
          onSuccess: (catalog) => ({ scripts: scripted.scriptCount(catalog) }),
          onFailure: (failure) => ({
            issues: failure.details
              .filter((issue) => issue.code === "finalize-script")
              .map(({ subject, fragment, message }) => ({
                subject,
                fragment,
                message,
              })),
          }),
        }),
        outcome === "accept"
          ? { scripts: 1 }
          : {
              issues: [
                {
                  subject: scripted.subject,
                  fragment: 0,
                  message: `Fragment 0 ${scripted.label} contains Finalize scripts`,
                },
              ],
            },
      );
    }),
);

it.effect(
  "should expose only referenceable providers and reject cross-source conflicts",
  () =>
    Effect.gen(function* () {
      const target = new TargetIdentity({
        kind: TargetKind.make("workspace"),
        name: "root",
      });

      const capability = ModuleCapability.make("example");

      const provider = (id: string): ModuleDefinition => ({
        ...extraModule,
        id: ModuleId.make(id),
        provides: [capability],
      });

      const officialProvider = provider("official-example");
      const localProvider = provider("local-example");
      const unrelatedProvider = provider("unrelated-example");

      const requester: ModuleDefinition = {
        ...extraModule,
        dependencies: [{ _tag: "required-capability", target, capability }],
      };

      const official = {
        ...testCatalog,
        modules: [...testCatalog.modules, officialProvider],
      };

      const unrelated = { targets: [], modules: [unrelatedProvider] };

      const sources = [
        { name: "official", requires: [] },
        { name: "ext", requires: ["official"] },
        { name: "unrelated", requires: ["official"] },
      ];

      const extension = { targets: [], modules: [requester, localProvider] };
      const fragments = [official, extension, unrelated];

      for (const [required, code] of [
        ["absent", "missing-source"],
        ["ext", "invalid-shape"],
      ] as const) {
        const invalidSources = sources.map((source) =>
          source.name === "ext"
            ? { ...source, requires: [...source.requires, required] }
            : source,
        );

        const error = yield* Effect.flip(
          compose(fragments, { sources: invalidSources }),
        );

        assert.deepStrictEqual(
          error.details.map(({ subject, code, fragment }) => ({
            subject,
            code,
            fragment,
          })),
          [{ subject: { _tag: "document" }, code, fragment: 1 }],
        );
      }

      const providers = yield* Effect.gen(function* () {
        const reader = yield* CatalogReader;
        const candidates = { capability, target };

        return {
          unrestricted: reader
            .getCapabilityProviders(candidates)
            .map(({ id }) => id),
          referenceable: reader
            .getCapabilityProviders({
              ...candidates,
              requestingModuleIds: [requester.id],
            })
            .map(({ id }) => id),
          shared: reader
            .getCapabilityProviders({
              ...candidates,
              requestingModuleIds: [requester.id, officialProvider.id],
            })
            .map(({ id }) => id),
        };
      }).pipe(
        Effect.provide(
          CatalogReader.fromFragments(fragments, {
            sources,
          }),
        ),
      );

      assert.sameMembers(providers.unrestricted, [
        officialProvider.id,
        localProvider.id,
        unrelatedProvider.id,
      ]);
      assert.sameMembers(providers.referenceable, [
        officialProvider.id,
        localProvider.id,
      ]);
      assert.deepStrictEqual(providers.shared, [officialProvider.id]);

      yield* compose(
        [official, { ...extension, modules: [requester] }, unrelated],
        { sources },
      );

      const unavailable = yield* Effect.flip(
        compose(
          [testCatalog, { ...extension, modules: [requester] }, unrelated],
          { sources },
        ),
      );

      assert.deepStrictEqual(
        unavailable.details.map(({ code, fragment, subject }) => ({
          code,
          fragment,
          subject,
        })),
        [
          {
            code: "unavailable-capability",
            fragment: 1,
            subject: { _tag: "module", id: requester.id },
          },
        ],
      );

      const failure = yield* Effect.flip(
        compose(
          [
            official,
            {
              ...extension,
              modules: [
                { ...requester, conflictsWith: [officialProvider.id] },
                localProvider,
              ],
            },
            unrelated,
          ],
          { sources, allowFinalizeScripts: true },
        ),
      );

      assert.deepStrictEqual(
        failure.details.map(({ code, fragment, subject }) => ({
          code,
          fragment,
          subject,
        })),
        [
          {
            code: "cross-source-conflict",
            fragment: 1,
            subject: { _tag: "module", id: requester.id },
          },
        ],
      );
    }),
);

it.effect(
  "should reject forEach contributions without a many-target role to repeat over",
  () =>
    Effect.gen(function* () {
      const workspace = new TargetIdentity({
        kind: TargetKind.make("workspace"),
        name: "",
      });

      const unrepeatable: ModuleDefinition = {
        ...extraModule,
        dependencies: [
          { _tag: "required-target", identity: workspace, role: "view" },
        ],
        contributions: [
          {
            _tag: "file",
            forEach: "view",
            path: "{{stack:connectionIdentifier}}.txt",
            contents: "",
          },
          {
            _tag: "ts-object-field",
            forEach: "view",
            path: "index.ts",
            targetVariable: "views",
            functionName: "Struct",
            field: "view",
            value: "{{stack:connectionIdentifier}}",
          },
        ],
      };

      const unconnected: ModuleDefinition = {
        ...extraModule,
        id: ModuleId.make("workspace-unconnected-example"),
        dependencies: [
          {
            _tag: "required-target",
            identity: workspace,
            role: "view",
            cardinality: "many",
          },
        ],
      };

      const error = yield* Effect.flip(
        compose([
          testCatalog,
          { targets: [], modules: [unrepeatable, unconnected] },
        ]),
      );

      assert.includeDeepMembers(
        error.details.map(({ code, message }) => ({ code, message })),
        [
          {
            code: "invalid-shape",
            message:
              "Module workspace-extra-example repeats contributions for role view, which is not a target dependency with cardinality many",
          },
          {
            code: "invalid-shape",
            message:
              "Module workspace-unconnected-example sets a cardinality on a target dependency without fromModule",
          },
          {
            code: "invalid-shape",
            message:
              "Module workspace-extra-example repeats a ts-object-field whose field does not use {{stack:connectionIdentifier}}",
          },
        ],
      );
    }),
);
