import { assert, describe, it } from "@effect/vitest";
import { compose } from "@repo/catalog/Catalog";
import {
  decodeDocument,
  readMarkdownIndexSeed,
  TEMPLATE_SYNTAX_CAPABILITY,
  validateCapabilities,
  V1_INTERPRETER_CAPABILITIES,
} from "@repo/catalog/Protocol";
import {
  CatalogCapabilityError,
  CatalogDocument,
  Contribution,
  DependencyRole,
  ModuleCapability,
  ModuleId,
  TargetIdentity,
  TargetKind,
} from "@repo/domain/Catalog";
import { ContributionTokenContext, RepositoryPath } from "@repo/domain/Plan";
import { StackConfig } from "@repo/domain/StackConfig";
import { Array as Arr, Effect, Schema } from "effect";
import {
  decodedTestCatalog,
  exportTestCatalog,
  testCatalog,
  withModuleContribution,
} from "./fixtures/testCatalog";

const extraFile = (contents: string) =>
  ({ _tag: "file", path: "extra.txt", contents }) as const;

const tokenContext = new ContributionTokenContext({
  targetPath: RepositoryPath.make("apps/server-api"),
  identity: new TargetIdentity({
    kind: TargetKind.make("server"),
    name: "api",
  }),
  config: new StackConfig({
    name: Schema.NonEmptyString.make("my-project"),
    runtime: { _tag: "bun" },
  }),
});

describe("CatalogProtocol", () => {
  it.effect(
    "requires Markdown index support and keeps guide paths inside the index directory",
    () =>
      Effect.gen(function* () {
        const original = yield* decodedTestCatalog;

        const guide = {
          sectionId: "db",
          path: "development/database.md",
          label: "Database",
          description: "Check a connection.",
        };

        const index = {
          _tag: "markdown-index",
          path: ".docs/README.md",
          contents: "# Project docs\n\n## Guides\n",
          guides: [guide],
        } as const;

        const document = withModuleContribution(original, [index]);

        const missing = yield* Effect.flip(
          validateCapabilities({
            ...document,
            requiredCapabilities: document.requiredCapabilities.filter(
              (name) => name !== "contribution:markdown-index",
            ),
          }),
        );

        assert.deepStrictEqual(missing.capabilities, [
          "contribution:markdown-index",
        ]);

        const invalid = yield* Effect.flip(
          decodeDocument(
            withModuleContribution(original, [
              {
                ...index,
                guides: [{ ...guide, path: "../private.md" }],
              },
            ]),
          ),
        );

        assert.include(invalid.message, '["path"]');
      }),
  );

  it.effect(
    "accepts the published v1 guide index fields at the catalog boundary",
    () =>
      Effect.gen(function* () {
        const original = yield* decodedTestCatalog;

        const contents =
          "# Project docs\n\n## Guides\n\n<!-- stack-effect:guide -->\n\n## Notes\n";

        const decoded = yield* decodeDocument(
          withModuleContribution(original, [
            {
              _tag: "markdown-index",
              path: ".docs/README.md",
              contents,
              previousParagraphs: ["See the project notes."],
              guides: [],
            },
          ]),
        );

        const index = decoded.modules
          .flatMap(({ contributions }) => contributions)
          .find(Contribution.guards["markdown-index"]);

        assert.deepStrictEqual(readMarkdownIndexSeed(index?.contents ?? ""), {
          heading: "Guides",
          contents: "# Project docs\n\n## Guides\n\n## Notes\n",
        });
        assert.deepStrictEqual(
          readMarkdownIndexSeed(
            "# Project docs\n\n<!-- stack-effect:guide -->\n",
          ),
          {
            heading: "Guides",
            contents: "# Project docs\n\n## Guides\n",
          },
        );
      }),
  );

  it.effect("negotiates Markdown sections and validates their stable IDs", () =>
    Effect.gen(function* () {
      const original = yield* decodedTestCatalog;

      const section = {
        _tag: "markdown-section",
        path: ".docs/development/telemetry.md",
        title: "Telemetry",
        sectionId: "local-grafana",
        contents: "## Start Grafana\n\nUse `{{stack:runCommand}} dev`.\n",
      } as const;

      const document = withModuleContribution(original, [section]);
      const required = ["contribution:markdown-section", "token:runCommand"];

      yield* decodeDocument(document);

      const missing = yield* Effect.flip(
        validateCapabilities({
          ...document,
          requiredCapabilities: document.requiredCapabilities.filter(
            (capability) => !required.includes(capability),
          ),
        }),
      );

      assert.sameMembers([...missing.capabilities], required);

      const invalid = yield* Effect.flip(
        decodeDocument(
          withModuleContribution(original, [
            { ...section, sectionId: "x -->\n## User notes" },
          ]),
        ),
      );

      assert.include(invalid.message, '["sectionId"]');
    }),
  );

  it.effect("rejects undeclared whole-edit capabilities before selection", () =>
    Effect.gen(function* () {
      const original = yield* decodedTestCatalog;

      const guarded = withModuleContribution(original, [
        {
          ...extraFile("fixture"),
          when: "telemetryMetrics",
          existingOnly: true,
        },
      ]);

      const required = [
        "contribution:when",
        "condition:telemetryMetrics",
        "contribution:existing-only",
      ];

      const error = yield* Effect.flip(
        validateCapabilities({
          ...guarded,
          requiredCapabilities: guarded.requiredCapabilities.filter(
            (id) => !required.includes(id),
          ),
        }),
      );

      assert.includeMembers(
        error.details.map(({ capability }) => capability),
        required,
      );
    }),
  );

  it.effect(
    "requires an anchor and a declared capability to preserve following arguments",
    () =>
      Effect.gen(function* () {
        const original = yield* decodedTestCatalog;

        const call = {
          _tag: "ts-call-arg",
          path: "main.ts",
          targetVariable: "main",
          functionName: "pipe",
          argument: "Effect.provide(telemetry)",
          import: {
            moduleSpecifier: "./telemetry",
            namedImports: ["telemetry"],
          },
          allowFollowingArguments: true,
        } as const;

        const invalid = yield* Effect.flip(
          decodeDocument(withModuleContribution(original, [call])),
        );

        assert.include(
          invalid.message,
          "allowFollowingArguments requires afterArgument",
        );

        const valid = withModuleContribution(original, [
          {
            ...call,
            afterArgument: "Layer.launch",
            forEach: "connected",
            requiredCall: {
              targetVariable: "layers",
              functionName: "merge",
              argumentLists: [["{{stack:connectionIdentifier}}"]],
            },
          },
        ]);

        const failed = yield* Effect.flip(
          validateCapabilities({
            ...valid,
            requiredCapabilities: valid.requiredCapabilities.filter(
              (capability) =>
                ![
                  "contribution:following-arguments",
                  "contribution:required-call",
                  "token:connectionIdentifier",
                ].includes(capability),
            ),
          }),
        );

        assert.includeMembers(
          failed.details.map(({ capability }) => capability),
          [
            "contribution:following-arguments",
            "contribution:required-call",
            "token:connectionIdentifier",
          ],
        );
      }),
  );

  it.effect("rejects an unknown guard in external catalog JSON", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        decodeDocument({
          formatVersion: 1,
          catalogId: "external",
          requiredCapabilities: V1_INTERPRETER_CAPABILITIES,
          targets: [
            {
              ...testCatalog.targets[0],
              contributions: [
                { ...extraFile("fixture"), when: "telemetryMetric" },
              ],
            },
          ],
          modules: [],
        }),
      );

      assert.include(error.message, '["when"]');
    }),
  );

  it.effect("requires the shared binding capability on the wire", () =>
    Effect.gen(function* () {
      const original = yield* decodedTestCatalog;

      const document = {
        ...original,
        requiredCapabilities: original.requiredCapabilities.filter(
          (capability) => capability !== "dependency:shared-binding",
        ),
        modules: original.modules.map((module) => ({
          ...module,
          dependencies: [
            ...module.dependencies,
            {
              _tag: "required-module" as const,
              target: "self" as const,
              moduleId: ModuleId.make("server-tool"),
              role: DependencyRole.make("server"),
              bindingModule: ModuleId.make("connection"),
            },
          ],
        })),
      };

      const failure = yield* Effect.flip(validateCapabilities(document));
      assert.include(
        failure.details.map(({ capability }) => capability),
        "dependency:shared-binding",
      );
    }),
  );

  it.effect(
    "requires the for-each and many-target capabilities on the wire",
    () =>
      Effect.gen(function* () {
        const original = yield* decodedTestCatalog;
        const [first, ...rest] = original.modules;
        assert.isDefined(first);

        const capabilities = [
          "dependency:connected-target:many",
          "contribution:for-each",
          "token:connectionIdentifier",
        ];

        const failure = yield* Effect.flip(
          validateCapabilities({
            ...original,
            requiredCapabilities: original.requiredCapabilities.filter(
              (capability) => !capabilities.includes(capability),
            ),
            modules: [
              {
                ...first,
                dependencies: [
                  ...first.dependencies,
                  {
                    _tag: "required-target",
                    identity: new TargetIdentity({
                      kind: TargetKind.make("workspace"),
                      name: "",
                    }),
                    role: DependencyRole.make("view"),
                    fromModule: ModuleId.make("connection"),
                    cardinality: "many",
                  },
                ],
                contributions: [
                  ...first.contributions,
                  {
                    _tag: "file",
                    forEach: DependencyRole.make("view"),
                    path: "{{stack:connectionIdentifier}}.txt",
                    contents: "",
                  },
                ],
              },
              ...rest,
            ],
          }),
        );

        assert.includeMembers(
          failure.details.map(({ capability }) => capability),
          capabilities,
        );
      }),
  );

  it.effect("rejects the connection identifier outside forEach", () =>
    Effect.gen(function* () {
      const original = yield* decodedTestCatalog;

      const failure = yield* Effect.flip(
        validateCapabilities(
          withModuleContribution(original, [
            extraFile("{{stack:connectionIdentifier}}"),
          ]),
        ),
      );

      assert.include(
        failure.details.map(({ capability }) => capability),
        "token:connectionIdentifier:outside-for-each",
      );
    }),
  );

  it.effect("rejects a many-target package outside its forEach", () =>
    Effect.gen(function* () {
      const original = yield* decodedTestCatalog;
      const [first, ...rest] = original.modules;
      assert.isDefined(first);

      const view = `{{stack:dependencyPackage=${first.id}/view}}`;

      const document = (
        contributions: ReadonlyArray<(typeof first.contributions)[number]>,
      ) => ({
        ...original,
        modules: [
          {
            ...first,
            dependencies: [
              ...first.dependencies,
              {
                _tag: "required-target" as const,
                identity: new TargetIdentity({
                  kind: TargetKind.make("workspace"),
                  name: "",
                }),
                role: DependencyRole.make("view"),
                fromModule: ModuleId.make("connection"),
                cardinality: "many" as const,
              },
            ],
            contributions: [...first.contributions, ...contributions],
          },
          ...rest,
        ],
      });

      const repeated = {
        _tag: "file" as const,
        forEach: DependencyRole.make("view"),
        path: "{{stack:connectionIdentifier}}.txt",
        contents: view,
      };

      yield* validateCapabilities(document([repeated]));

      const failure = yield* Effect.flip(
        validateCapabilities(document([repeated, extraFile(view)])),
      );

      assert.include(
        failure.details.map(({ capability }) => capability),
        "token:dependencyPackage:outside-for-each",
      );

      // Code fields stay literal outside `forEach`, so Apply would write the token verbatim.
      const literalImport = yield* Effect.flip(
        validateCapabilities(
          document([
            repeated,
            {
              _tag: "ts-call-arg",
              path: "src/index.ts",
              targetVariable: "layers",
              functionName: "Layer.mergeAll",
              argument: "View",
              import: { moduleSpecifier: view, namedImports: ["View"] },
            },
          ]),
        ),
      );

      assert.include(
        literalImport.details.map(({ capability }) => capability),
        "token:dependencyPackage:outside-for-each",
      );

      const [owner, ...targets] = original.targets;
      assert.isDefined(owner);

      const fromTarget = yield* Effect.flip(
        validateCapabilities({
          ...document([repeated]),
          targets: [
            {
              ...owner,
              contributions: [...owner.contributions, extraFile(view)],
            },
            ...targets,
          ],
        }),
      );

      assert.deepStrictEqual(
        fromTarget.details.map(({ subject, capability }) => ({
          subject,
          capability,
        })),
        [
          {
            subject: { _tag: "target", kind: owner.kind },
            capability: "token:dependencyPackage:outside-for-each",
          },
        ],
      );
    }),
  );

  it.effect("rejects CAFE dependency package tokens in Finalize commands", () =>
    Effect.gen(function* () {
      const original = yield* decodedTestCatalog;

      const failure = yield* Effect.flip(
        validateCapabilities({
          ...original,
          modules: original.modules.map((module) => ({
            ...module,
            scripts: [
              {
                label: "Deploy",
                phase: "finalize" as const,
                command:
                  "bun --filter {{stack:dependencyPackage=workspace-alchemy-cafe/cloudflare-worker}} deploy",
              },
            ],
          })),
        }),
      );

      assert.isTrue(
        failure.details.some(
          ({ capability }) =>
            capability === "token:dependencyPackage:output-only",
        ),
      );
    }),
  );

  it.effect(
    "should preserve other template grammars through decoding and rendering",
    () =>
      Effect.gen(function* () {
        const original = yield* decodedTestCatalog;

        const literal =
          "ref: ${{ github.ref }}\nhelm: {{ .Release.Name }}\nhandlebars: {{projectName}}";

        const document = withModuleContribution(original, [
          extraFile(literal + "\nname: {{stack:projectName}}"),
        ]);

        const decoded = yield* decodeDocument(
          yield* Schema.encodeEffect(CatalogDocument)(document),
        );

        const contribution = decoded.modules
          .flatMap((module) => module.contributions)
          .find((item) => item.path === "extra.txt");

        assert.isTrue(contribution?._tag === "file");

        if (contribution?._tag !== "file") return;
        assert.strictEqual(
          tokenContext.resolve(contribution.contents),
          literal + "\nname: my-project",
        );
      }),
  );

  it.effect(
    "should reject a legacy document even when it has no directives",
    () =>
      Effect.gen(function* () {
        const original = yield* decodedTestCatalog;

        const encoded = yield* Schema.encodeEffect(CatalogDocument)({
          ...original,
          targets: [],
          modules: [],
          requiredCapabilities: [],
        });

        const failure = yield* Effect.flip(decodeDocument(encoded));
        assert.instanceOf(failure, CatalogCapabilityError);
        assert.deepStrictEqual(failure.details, [
          {
            subject: { _tag: "document" },
            capability: TEMPLATE_SYNTAX_CAPABILITY,
          },
        ]);
      }),
  );

  it.effect(
    "should accept a flat catalog when hierarchical-name capability is absent",
    () =>
      Effect.gen(function* () {
        const original = yield* decodedTestCatalog;

        const flat = {
          ...original,
          requiredCapabilities: original.requiredCapabilities.filter(
            (name) => name !== "target:hierarchical-name",
          ),
        };

        const document = yield* decodeDocument(
          yield* Schema.encodeEffect(CatalogDocument)(flat),
        );

        assert.deepStrictEqual(
          document.requiredCapabilities,
          flat.requiredCapabilities,
        );
      }),
  );

  it.effect("should reject a catalog target with an unknown wire field", () =>
    Effect.gen(function* () {
      const original = yield* decodedTestCatalog;
      const base = yield* Schema.encodeEffect(CatalogDocument)(original);

      const error = yield* Effect.flip(
        decodeDocument({
          ...base,
          targets: base.targets.map((target) =>
            target.kind === "package"
              ? { ...target, unknownWireField: true }
              : target,
          ),
        }),
      );

      assert.strictEqual(error._tag, "SchemaError");
    }),
  );

  const owner = new TargetIdentity({
    kind: TargetKind.make("package"),
    name: "sdk/client",
  });

  for (const usage of [
    "default",
    "owner",
    "required-target",
    "required-module",
    "required-capability",
  ] as const) {
    it.effect(
      `should negotiate hierarchical-name capability when a catalog uses a nested ${usage}`,
      () =>
        Effect.gen(function* () {
          const original = yield* decodedTestCatalog;

          const dependency =
            usage === "required-target"
              ? { _tag: usage, identity: owner }
              : usage === "required-module"
                ? {
                    _tag: usage,
                    target: owner,
                    moduleId: ModuleId.make("domain-api-contracts"),
                  }
                : {
                    _tag: "required-capability" as const,
                    target: owner,
                    capability: ModuleCapability.make("sql"),
                  };

          const document = {
            ...original,
            targets: original.targets.map((target) =>
              usage === "default" && target.kind === "package"
                ? { ...target, defaultName: owner.name }
                : target,
            ),
            modules: original.modules.map((module, index) =>
              index !== 2 || usage === "default"
                ? module
                : {
                    ...module,
                    ...(usage === "owner"
                      ? {
                          supportedOn: [
                            { _tag: "identity" as const, identity: owner },
                          ],
                        }
                      : { dependencies: [dependency] }),
                  },
            ),
          };

          const flat = original.requiredCapabilities.filter(
            (name) => name !== "target:hierarchical-name",
          );

          const omitted = yield* Effect.flip(
            validateCapabilities({
              ...document,
              requiredCapabilities: flat,
            }),
          );

          assert.include(omitted.capabilities, "target:hierarchical-name");

          const decoded = yield* decodeDocument(
            yield* Schema.encodeEffect(CatalogDocument)(document),
          );

          assert.include(
            (yield* Effect.flip(validateCapabilities(decoded, flat)))
              .capabilities,
            "target:hierarchical-name",
          );
        }),
    );
  }

  it.effect(
    "should accept contribution text containing slashes when no target identity is nested",
    () =>
      Effect.gen(function* () {
        const original = yield* decodedTestCatalog;

        const document = {
          ...original,
          requiredCapabilities: V1_INTERPRETER_CAPABILITIES.filter(
            (name) => name !== "target:hierarchical-name",
          ),
          modules: original.modules.map((module, index) =>
            index === 2
              ? {
                  ...module,
                  contributions: [
                    extraFile("sdk/client and packages/sdk/client"),
                  ],
                }
              : module,
          ),
        };

        yield* validateCapabilities(document);
      }),
  );

  it.effect(
    "should round-trip every definition with TargetIdentity behavior when the catalog is exported and decoded",
    () =>
      Effect.gen(function* () {
        const json = yield* exportTestCatalog();

        const document = yield* Schema.decodeEffect(
          Schema.fromJsonString(CatalogDocument),
        )(json);

        assert.strictEqual(document.formatVersion, 1);
        assert.strictEqual(document.targets.length, testCatalog.targets.length);
        assert.strictEqual(document.modules.length, testCatalog.modules.length);

        const dependency = document.modules
          .flatMap((module) => module.dependencies)
          .find((item) => item._tag === "required-module");

        assert.isDefined(dependency);
        assert.strictEqual(dependency._tag, "required-module");
        assert.instanceOf(dependency.target, TargetIdentity);
        assert.isTrue(dependency.target.toKey().length > 0);

        const encoded = yield* Schema.encodeEffect(
          Schema.fromJsonString(CatalogDocument),
        )(document);

        assert.strictEqual(encoded, json.trim());
      }),
  );

  it.effect(
    "should refuse the document when it requires an interpreter capability outside the fixed v1 set",
    () =>
      Effect.gen(function* () {
        const document = yield* decodedTestCatalog;

        const failure = yield* Effect.flip(
          validateCapabilities({
            ...document,
            requiredCapabilities: [
              ...document.requiredCapabilities,
              "token:unknown",
            ],
          }),
        );

        assert.include(failure.capabilities, "token:unknown");
        assert.deepStrictEqual(
          failure.details.find((issue) => issue.capability === "token:unknown")
            ?.subject,
          { _tag: "document" },
        );
      }),
  );

  it.effect(
    "should refuse a new template token and attribute it to its module when metadata omits it",
    () =>
      Effect.gen(function* () {
        const document = yield* decodedTestCatalog;
        const first = document.modules[0];
        assert.isDefined(first);

        const failure = yield* Effect.flip(
          validateCapabilities(
            withModuleContribution(document, [extraFile("{{stack:unknown}}")]),
          ),
        );

        assert.include(failure.capabilities, "token:unknown");
        assert.deepStrictEqual(
          failure.details.filter(
            (issue) => issue.capability === "token:unknown",
          ),
          [
            {
              subject: { _tag: "module", id: first.id },
              capability: "token:unknown",
            },
          ],
        );
      }),
  );

  it.effect.each([
    "{{stack: runtime }}",
    "{{stack:#if runtime =bun}}bun{{stack:/if}}",
    "{{stack:#if runtime=bun}}bun",
    "bun{{stack:/if}}",
    "{{stack:#if runtime=bun}}{{stack:#if lint}}nested{{stack:/if}}{{stack:/if}}",
  ])(
    "should refuse the template when the renderer leaves %s unresolved",
    (contents) =>
      Effect.gen(function* () {
        assert.match(tokenContext.resolve(contents), /\{\{/);
        const document = yield* decodedTestCatalog;

        const failure = yield* Effect.flip(
          validateCapabilities(
            withModuleContribution(document, [extraFile(contents)]),
          ),
        );

        const [owner] = document.modules;
        assert.isDefined(owner);
        assert.deepStrictEqual(failure.details, [
          {
            subject: { _tag: "module", id: owner.id },
            capability: "syntax:malformed-template",
          },
        ]);
      }),
  );

  it.effect(
    "should report a malformed template when conditional delimiters are split across file contributions",
    () =>
      Effect.gen(function* () {
        const document = yield* decodedTestCatalog;

        const failure = yield* Effect.flip(
          validateCapabilities(
            withModuleContribution(document, [
              {
                _tag: "file",
                path: "open.txt",
                contents: "{{stack:#if runtime=bun}}",
              },
              { _tag: "file", path: "close.txt", contents: "{{stack:/if}}" },
            ]),
          ),
        );

        assert.include(failure.capabilities, "syntax:malformed-template");
      }),
  );

  it.effect(
    "should decode a source and fail composition with missing-reference when its cross-source references are absent",
    () =>
      Effect.gen(function* () {
        const official = yield* decodedTestCatalog;

        const module = official.modules.find((item) =>
          item.dependencies.some(
            (dependency) => dependency._tag === "required-module",
          ),
        );

        assert.isDefined(module);

        const encoded = yield* Schema.encodeEffect(CatalogDocument)({
          ...official,
          targets: [],
          modules: [module],
        });

        const fragment = yield* decodeDocument(encoded);
        assert.strictEqual(fragment.modules.length, 1);
        const error = yield* Effect.flip(compose([fragment]));
        assert.deepStrictEqual(
          Arr.dedupe(error.details.map((issue) => issue.code)),
          ["missing-reference"],
        );
      }),
  );

  it.effect(
    "should keep the capability message and attribute target usage when a target uses an undeclared token",
    () =>
      Effect.gen(function* () {
        const document = yield* decodedTestCatalog;
        const [target, ...targets] = document.targets;
        assert.isDefined(target);

        const failure = yield* Effect.flip(
          validateCapabilities({
            ...document,
            requiredCapabilities: [
              ...document.requiredCapabilities,
              "token:declaredOnly",
            ],
            targets: [
              {
                ...target,
                contributions: [
                  ...target.contributions,
                  {
                    _tag: "file",
                    path: "used.txt",
                    contents: "{{stack:usedOnly}}",
                  },
                ],
              },
              ...targets,
            ],
          }),
        );

        assert.strictEqual(
          failure.message,
          "Catalog requires unsupported or undeclared interpreter capabilities: token:declaredOnly, token:usedOnly",
        );
        assert.deepStrictEqual(failure.details, [
          { subject: { _tag: "document" }, capability: "token:declaredOnly" },
          {
            subject: { _tag: "target", kind: target.kind },
            capability: "token:usedOnly",
          },
        ]);
      }),
  );
});
