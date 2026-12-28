import { assert, describe, it, layer } from "@effect/vitest";
import { OfficialCatalogLayer } from "@repo/catalog-official/service";
import { CatalogReader } from "@repo/catalog/Catalog";
import {
  type CatalogFragment,
  ModuleCapability,
  DependencyRole,
  type ModuleDefinition,
  LABS_CATALOG_URL,
  ModuleId,
  TargetIdentity,
  TargetKind,
} from "@repo/domain/Catalog";
import type {
  RecipeProviderStrategy,
  RecipeTargetSpec,
} from "@repo/domain/Recipe";
import type { Selection } from "@repo/domain/Selection";
import { StackConfig, StackConfigDefaults } from "@repo/domain/StackConfig";
import { BlueprintResolver } from "@repo/scaffold/Blueprint";
import { RecipeResolver } from "@repo/scaffold/Recipe";
import { Effect, Layer, Predicate, Schema } from "effect";
import { module, ProviderCatalogLayer, target } from "./fixtures/scaffold";

describe("RecipeResolver", () => {
  // A custom-only source keeps official workspace tools out of the selection.
  const config = Schema.decodeSync(StackConfig)({
    name: "provider-project",
    runtime: { _tag: "bun" },
    catalogs: [
      { name: "providers", url: "https://example.test/providers.json" },
    ],
  });

  const recipeTarget = (
    kind: string,
    name: string,
    ...modules: ReadonlyArray<string>
  ): RecipeTargetSpec => ({
    target: new TargetIdentity({ kind: TargetKind.make(kind), name }),
    modules: modules.map((id) => ModuleId.make(id)),
  });

  const resolve = Effect.fnUntraced(function* (
    targets: ReadonlyArray<RecipeTargetSpec>,
    providerStrategy: RecipeProviderStrategy = { _tag: "fail-on-ambiguous" },
  ) {
    const recipes = yield* RecipeResolver;

    return yield* recipes.resolve({ targets }, { config, providerStrategy });
  });

  const modulesOn = (selection: Selection, targetKey: string) =>
    selection.targets
      .find((target) => target.identity.toKey() === targetKey)
      ?.modules.map((module) => module.id);

  const resolveLayer = <E>(catalog: Layer.Layer<CatalogReader, E>) =>
    Layer.merge(RecipeResolver.layer, BlueprintResolver.layer).pipe(
      Layer.provide(catalog),
    );

  const TestLayer = resolveLayer(ProviderCatalogLayer);

  const sqlProvider = (id: string, ...kinds: ReadonlyArray<string>) =>
    module(id, "package", {
      supportedOn: kinds.map((kind) => ({
        _tag: "kind" as const,
        kind: TargetKind.make(kind),
      })),
      provides: [ModuleCapability.make("sql")],
    });

  const requiresSql = (
    kind: string,
    name: string,
  ): ModuleDefinition["dependencies"][number] => ({
    _tag: "required-capability",
    target: new TargetIdentity({ kind: TargetKind.make(kind), name }),
    capability: ModuleCapability.make("sql"),
  });

  it.effect(
    "places a companion module on the server bound to its connection",
    () => {
      const client = recipeTarget("client", "dashboard", "counter");
      const tools = recipeTarget("server", "tools");
      const fallback = recipeTarget("server", "").target;
      const role = DependencyRole.make("server");
      const connection = ModuleId.make("connect");

      const catalog = CatalogReader.fromFragments([
        {
          targets: [
            target("workspace"),
            target("client"),
            target("server", { defaultName: "api" }),
          ],
          modules: [
            module("connect", "client", {
              dependencies: [
                {
                  _tag: "required-module",
                  target: fallback,
                  moduleId: ModuleId.make("page"),
                  role,
                },
              ],
            }),
            module("counter", "client", {
              dependencies: [
                {
                  _tag: "required-module",
                  target: fallback,
                  moduleId: ModuleId.make("counter-tool"),
                  role,
                  bindingModule: connection,
                },
                {
                  _tag: "required-module",
                  target: "self",
                  moduleId: connection,
                },
              ],
            }),
            module("page", "server"),
            module("counter-tool", "server", {
              dependencies: [
                {
                  _tag: "required-capability",
                  target: "self",
                  capability: ModuleCapability.make("sql"),
                },
              ],
            }),
            sqlProvider("sql-tools", "server"),
          ],
        },
      ]);

      return Effect.gen(function* () {
        const recipes = yield* RecipeResolver;
        const blueprints = yield* BlueprintResolver;

        const selection = yield* recipes.resolve(
          {
            targets: [client, tools],
            bindings: [
              {
                owner: client.target,
                moduleId: connection,
                role,
                target: tools.target,
              },
            ],
          },
          { config, providerStrategy: { _tag: "first-provider" } },
        );

        const blueprint = yield* blueprints.resolve(selection, config);
        assert.deepStrictEqual(modulesOn(selection, "server/tools"), [
          ModuleId.make("sql-tools"),
        ]);
        assert.sameMembers(
          blueprint.nodes
            .filter(
              (node) =>
                Predicate.isTagged(node, "attached-module") &&
                (node.moduleId === "page" || node.moduleId === "counter-tool"),
            )
            .map((node) => node.id),
          ["server/tools#page", "server/tools#counter-tool"],
        );
      }).pipe(Effect.provide(resolveLayer(catalog)));
    },
  );

  const DefaultAppCatalogLayer = resolveLayer(
    CatalogReader.fromFragments([
      {
        targets: [
          target("workspace"),
          target("client"),
          target("server", { defaultName: "api" }),
        ],
        modules: [
          sqlProvider("sql-server", "server"),
          sqlProvider("sql-alternate", "server"),
          module("client-consumer", "client", {
            dependencies: [requiresSql("server", "api")],
          }),
          module("client-default-consumer", "client", {
            dependencies: [requiresSql("server", "")],
          }),
          module("client-custom-consumer", "client", {
            dependencies: [requiresSql("server", "backoffice")],
          }),
        ],
      },
    ]),
  );

  it.effect(
    "keeps the same target key when the catalog default is named explicitly",
    () =>
      Effect.gen(function* () {
        const blueprints = yield* BlueprintResolver;
        const omitted = yield* resolve([recipeTarget("server", "")]);
        const explicit = yield* resolve([recipeTarget("server", "api")]);

        const implicitBlueprint = yield* blueprints.resolve(omitted, config);
        const explicitBlueprint = yield* blueprints.resolve(explicit, config);
        assert.deepStrictEqual(
          implicitBlueprint.nodes.map(({ id }) => id),
          explicitBlueprint.nodes.map(({ id }) => id),
        );
      }).pipe(Effect.provide(DefaultAppCatalogLayer)),
  );

  it.effect(
    "keeps app placement and provider choice when replaying a copied recipe",
    () =>
      Effect.gen(function* () {
        const recipes = yield* RecipeResolver;
        const blueprints = yield* BlueprintResolver;

        for (const [moduleId, recipeName, key] of [
          ["client-consumer", "api", "server/api"],
          ["client-default-consumer", "", "server/"],
          ["client-custom-consumer", "backoffice", "server/backoffice"],
        ] as const) {
          const client = recipeTarget("client", "web", moduleId);

          const selection = yield* resolve([client], {
            _tag: "first-provider",
          });

          const command = recipes.renderCreateCommand({ config, selection });

          assert.deepStrictEqual(modulesOn(selection, key), [
            ModuleId.make("sql-server"),
          ]);
          assert.include(command, `--target server/${recipeName}:sql-server`);

          const replay = yield* resolve([
            client,
            recipeTarget("server", recipeName, "sql-server"),
          ]);

          assert.deepStrictEqual(
            yield* blueprints.resolve(replay, config),
            yield* blueprints.resolve(selection, config),
          );
        }
      }).pipe(Effect.provide(DefaultAppCatalogLayer)),
  );

  it.effect("keeps an explicit provider choice on a named app", () =>
    Effect.gen(function* () {
      const blueprints = yield* BlueprintResolver;
      const server = recipeTarget("server", "api");

      const selection = yield* resolve(
        [recipeTarget("client", "web", "client-consumer"), server],
        {
          _tag: "explicit",
          providers: [
            {
              target: server.target,
              capability: ModuleCapability.make("sql"),
              moduleId: ModuleId.make("sql-alternate"),
            },
          ],
        },
      );

      assert.deepStrictEqual(modulesOn(selection, "server/api"), [
        ModuleId.make("sql-alternate"),
      ]);
      yield* blueprints.resolve(selection, config);
    }).pipe(Effect.provide(DefaultAppCatalogLayer)),
  );

  it.effect(
    "checks default app provider eligibility before choosing any provider",
    () =>
      Effect.gen(function* () {
        for (const modules of [
          ["client-sql", "client-log"],
          ["client-log", "client-sql"],
        ]) {
          const error = yield* Effect.flip(
            resolve([recipeTarget("client", "web", ...modules)]),
          );

          assert.strictEqual(error._tag, "AmbiguousRecipeProvider");
        }
      }).pipe(
        Effect.provide(
          resolveLayer(
            CatalogReader.fromFragments([
              {
                targets: [
                  target("workspace"),
                  target("client"),
                  target("server", { defaultName: "api" }),
                ],
                modules: [
                  sqlProvider("sql-server", "server"),
                  module("sql-default", "server", {
                    supportedOn: [
                      {
                        _tag: "identity",
                        identity: recipeTarget("server", "").target,
                      },
                    ],
                    provides: [ModuleCapability.make("sql")],
                  }),
                  module("server-logger", "server", {
                    provides: [ModuleCapability.make("log")],
                  }),
                  module("client-sql", "client", {
                    dependencies: [requiresSql("server", "api")],
                  }),
                  module("client-log", "client", {
                    dependencies: [
                      {
                        _tag: "required-capability",
                        target: recipeTarget("server", "api").target,
                        capability: ModuleCapability.make("log"),
                      },
                    ],
                  }),
                ],
              },
            ]),
          ),
        ),
      ),
  );

  it.effect(
    "keeps cached providers separate when app defaults claim the same path",
    () =>
      Effect.gen(function* () {
        const blueprints = yield* BlueprintResolver;

        const selection = yield* resolve([
          recipeTarget("server-mcp", "", "mcp-sql"),
          recipeTarget("client", "web", "client-mcp-consumer"),
        ]);

        const server = selection.targets.find(
          ({ identity }) => identity.kind === "server",
        );

        assert.deepStrictEqual(
          server?.modules.map(({ id }) => id),
          [ModuleId.make("server-sql")],
        );

        const conflict = yield* Effect.flip(
          blueprints.resolve(selection, config),
        );

        assert.include(conflict.message, "Overlapping target ownership");
      }).pipe(
        Effect.provide(
          resolveLayer(
            CatalogReader.fromFragments([
              {
                targets: [
                  target("workspace"),
                  target("client"),
                  target("server", { defaultName: "mcp" }),
                  target("server-mcp", { defaultName: "" }),
                ],
                modules: [
                  sqlProvider("server-sql", "server"),
                  sqlProvider("mcp-sql", "server-mcp"),
                  module("client-mcp-consumer", "client", {
                    dependencies: [requiresSql("server", "mcp")],
                  }),
                ],
              },
            ]),
          ),
        ),
      ),
  );

  /**
   * A custom source, listed first, that contributes another `sql` provider, a
   * consumer that can use either provider, and a module that hard-requires
   * `sql-custom`, all to the official package target. Official modules cannot
   * reference `sql-custom`.
   */
  const SourcesCatalogLayer = CatalogReader.fromFragments(
    [
      {
        targets: [],
        modules: [
          sqlProvider("sql-custom", "package"),
          module("custom-repository", "package", {
            dependencies: [requiresSql("package", "db")],
          }),
          module("custom-sql-pin", "package", {
            dependencies: [
              {
                _tag: "required-module",
                target: "self",
                moduleId: ModuleId.make("sql-custom"),
              },
            ],
          }),
        ],
      },
      {
        targets: [target("workspace"), target("package")],
        modules: [
          sqlProvider("sql-official", "package"),
          module("official-repository", "package", {
            dependencies: [requiresSql("package", "db")],
          }),
        ],
      },
    ] satisfies ReadonlyArray<CatalogFragment>,
    {
      sources: [
        { name: "custom", requires: ["official"] },
        { name: "official", requires: [] },
      ],
    },
  );

  /**
   * `sql-first` precedes `sql-required`, which modules and the `db` target
   * attach as a hard dependency.
   */
  const HardDependencyCatalogLayer = CatalogReader.fromFragments([
    {
      targets: [
        target("workspace"),
        target("package"),
        target("db", { requiredModules: [ModuleId.make("sql-required")] }),
      ],
      modules: [
        sqlProvider("sql-first", "package", "db"),
        sqlProvider("sql-required", "package", "db"),
        module("hard-repository", "package", {
          dependencies: [
            {
              _tag: "required-module",
              target: new TargetIdentity({
                kind: TargetKind.make("package"),
                name: "db",
              }),
              moduleId: ModuleId.make("sql-required"),
            },
            requiresSql("package", "db"),
          ],
        }),
        module("db-repository", "db", {
          dependencies: [requiresSql("db", "main")],
        }),
      ],
    } satisfies CatalogFragment,
  ]);

  const strategies: ReadonlyArray<RecipeProviderStrategy> = [
    { _tag: "fail-on-ambiguous" },
    { _tag: "first-provider" },
  ];

  layer(TestLayer)("resolve", (it) => {
    it.effect(
      "should report a missing configured tool in a custom-only catalog",
      () =>
        Effect.gen(function* () {
          const recipes = yield* RecipeResolver;
          const recipe = { targets: [] };
          const providerStrategy = { _tag: "fail-on-ambiguous" as const };
          yield* recipes.resolve(recipe, { config, providerStrategy });

          const error = yield* Effect.flip(
            recipes.resolve(recipe, {
              config: new StackConfig({
                name: config.name,
                runtime: config.runtime,
                catalogs: config.catalogs,
                lint: "biome",
              }),
              providerStrategy,
            }),
          );

          assert(Predicate.isTagged(error, "InvalidRecipeSpec"));
          assert.deepStrictEqual(
            error.issues.map(({ path }) => path),
            [["config"]],
          );
        }),
    );

    it.effect(
      "should add the only provider when a selected module requires a capability",
      () =>
        Effect.gen(function* () {
          const selection = yield* resolve([
            recipeTarget("package", "cache", "cache-redis"),
          ]);

          assert.deepStrictEqual(modulesOn(selection, "package/secrets"), [
            ModuleId.make("secrets-env"),
          ]);

          const blueprints = yield* BlueprintResolver;
          const blueprint = yield* blueprints.resolve(selection, config);
          assert.isTrue(
            blueprint.nodes.some(
              (node) => node.id === "package/secrets#secrets-env",
            ),
          );
        }),
    );

    it.effect(
      "should add providers for modules it reaches through dependencies and added providers",
      () =>
        Effect.gen(function* () {
          const selection = yield* resolve([
            recipeTarget("server", "api", "server-sessions"),
          ]);

          assert.deepStrictEqual(modulesOn(selection, "package/cache"), [
            ModuleId.make("cache-redis"),
          ]);
          assert.deepStrictEqual(modulesOn(selection, "package/secrets"), [
            ModuleId.make("secrets-env"),
          ]);
          assert.strictEqual(
            modulesOn(selection, "package/sessions"),
            undefined,
          );
        }),
    );

    it.effect(
      "should fail with the candidates when several modules provide a capability",
      () =>
        Effect.gen(function* () {
          const error = yield* resolve([
            recipeTarget("package", "db", "todo-repository"),
          ]).pipe(Effect.flip);

          assert.strictEqual(error._tag, "AmbiguousRecipeProvider");

          if (!Predicate.isTagged(error, "AmbiguousRecipeProvider")) return;
          assert.deepStrictEqual<ReadonlyArray<string>>(
            error.requestingModuleIds,
            ["todo-repository"],
          );
          assert.strictEqual(error.target.toKey(), "package/db");
          assert.strictEqual(error.capability, "db-sql");
          assert.deepStrictEqual(
            error.providers.map((provider) => provider.moduleId),
            ["sql-sqlite", "sql-postgres"],
          );
        }),
    );

    it.effect(
      "should fail when no provider supports the configured runtime",
      () =>
        Effect.gen(function* () {
          const error = yield* resolve([
            recipeTarget("package", "metrics", "metrics"),
          ]).pipe(Effect.flip);

          assert.strictEqual(error._tag, "MissingRecipeProvider");

          if (!Predicate.isTagged(error, "MissingRecipeProvider")) return;
          assert.deepStrictEqual<ReadonlyArray<string>>(
            error.requestingModuleIds,
            ["metrics"],
          );
          assert.strictEqual(error.target.toKey(), "package/telemetry");
          assert.strictEqual(error.capability, "telemetry");
        }),
    );

    it.effect(
      "should add the first provider in catalog order with the first-provider strategy",
      () =>
        Effect.gen(function* () {
          const selection = yield* resolve(
            [recipeTarget("package", "db", "todo-repository")],
            { _tag: "first-provider" },
          );

          assert.deepStrictEqual(modulesOn(selection, "package/db"), [
            ModuleId.make("todo-repository"),
            ModuleId.make("sql-sqlite"),
          ]);
        }),
    );

    it.effect(
      "should keep the selection when the recipe already selects a provider",
      () =>
        Effect.gen(function* () {
          const selection = yield* resolve([
            recipeTarget("package", "db", "todo-repository", "sql-postgres"),
          ]);

          assert.deepStrictEqual(modulesOn(selection, "package/db"), [
            ModuleId.make("todo-repository"),
            ModuleId.make("sql-postgres"),
          ]);
        }),
    );

    it.effect(
      "should add the provider an explicit strategy names among several candidates",
      () =>
        Effect.gen(function* () {
          const selection = yield* resolve(
            [recipeTarget("package", "db", "todo-repository")],
            {
              _tag: "explicit",
              providers: [
                {
                  target: recipeTarget("package", "db").target,
                  capability: ModuleCapability.make("db-sql"),
                  moduleId: ModuleId.make("sql-postgres"),
                },
              ],
            },
          );

          assert.deepStrictEqual(modulesOn(selection, "package/db"), [
            ModuleId.make("todo-repository"),
            ModuleId.make("sql-postgres"),
          ]);
        }),
    );

    for (const [label, targetName, capability] of [
      ["another target", "analytics", "db-sql"],
      ["another capability", "db", "secrets"],
    ] as const) {
      it.effect(
        `should keep provider ambiguity when an explicit choice names ${label}`,
        () =>
          Effect.gen(function* () {
            const error = yield* Effect.flip(
              resolve([recipeTarget("package", "db", "todo-repository")], {
                _tag: "explicit",
                providers: [
                  {
                    target: recipeTarget("package", targetName).target,
                    capability: ModuleCapability.make(capability),
                    moduleId: ModuleId.make("sql-postgres"),
                  },
                ],
              }),
            );

            assert(Predicate.isTagged(error, "AmbiguousRecipeProvider"));
            assert.strictEqual(error.target.toKey(), "package/db");
            assert.strictEqual(error.capability, "db-sql");
          }),
      );
    }

    it.effect(
      "should reject an explicit provider that cannot provide the capability on that target",
      () =>
        Effect.gen(function* () {
          const error = yield* resolve(
            [recipeTarget("package", "db", "todo-repository")],
            {
              _tag: "explicit",
              providers: [
                {
                  target: recipeTarget("package", "db").target,
                  capability: ModuleCapability.make("db-sql"),
                  moduleId: ModuleId.make("telemetry-deno"),
                },
              ],
            },
          ).pipe(Effect.flip);

          assert.strictEqual(error._tag, "InvalidRecipeProvider");

          if (!Predicate.isTagged(error, "InvalidRecipeProvider")) return;
          assert.strictEqual(error.moduleId, "telemetry-deno");
          assert.deepStrictEqual(
            error.providers.map((provider) => provider.moduleId),
            ["sql-sqlite", "sql-postgres"],
          );
        }),
    );
  });

  layer(resolveLayer(SourcesCatalogLayer))("resolve across sources", (it) => {
    it.effect(
      "should consider only providers the requesting module's source may reference",
      () =>
        Effect.gen(function* () {
          for (const strategy of strategies) {
            const selection = yield* resolve(
              [recipeTarget("package", "db", "official-repository")],
              strategy,
            );

            assert.deepStrictEqual(
              modulesOn(selection, "package/db"),
              [
                ModuleId.make("official-repository"),
                ModuleId.make("sql-official"),
              ],
              strategy._tag,
            );
          }
        }),
    );

    it.effect(
      "should choose the same provider whatever order its requesters are listed in",
      () =>
        Effect.gen(function* () {
          const blueprints = yield* BlueprintResolver;
          const requesters = ["official-repository", "custom-repository"];

          const [forward, reversed] = yield* Effect.forEach(
            [requesters, requesters.toReversed()],
            (modules) =>
              resolve([recipeTarget("package", "db", ...modules)]).pipe(
                Effect.flatMap((selection) => blueprints.resolve(selection)),
              ),
          );

          assert.deepStrictEqual(reversed, forward);
          assert.isTrue(
            forward?.nodes.some(
              (node) =>
                Predicate.isTagged(node, "attached-module") &&
                node.moduleId === "sql-official",
            ),
          );
        }),
    );
  });

  layer(resolveLayer(SourcesCatalogLayer))(
    "resolve a hard provider across sources",
    (it) => {
      it.effect(
        "should leave a hard provider a requester cannot reference for Blueprint to name",
        () =>
          Effect.gen(function* () {
            const blueprints = yield* BlueprintResolver;

            const selection = yield* resolve([
              recipeTarget(
                "package",
                "db",
                "official-repository",
                "custom-sql-pin",
              ),
            ]);

            const error = yield* Effect.flip(blueprints.resolve(selection));

            assert.notInclude(
              modulesOn(selection, "package/db") ?? [],
              ModuleId.make("sql-official"),
            );
            assert.include(
              error.message,
              "Ignored sql-custom from catalog custom, which official-repository cannot reference.",
            );
          }),
      );
    },
  );

  layer(resolveLayer(HardDependencyCatalogLayer))(
    "resolve with hard dependencies",
    (it) => {
      it.effect(
        "should select the hard-required provider instead of choosing another",
        () =>
          Effect.gen(function* () {
            const blueprints = yield* BlueprintResolver;

            const cases = [
              {
                recipe: recipeTarget("package", "db", "hard-repository"),
                targetKey: "package/db",
              },
              {
                recipe: recipeTarget("db", "main", "db-repository"),
                targetKey: "db/main",
              },
            ];

            for (const strategy of strategies) {
              for (const { recipe, targetKey } of cases) {
                const selection = yield* resolve([recipe], strategy);

                const providers = modulesOn(selection, targetKey)?.filter(
                  (id) => id.startsWith("sql-"),
                );

                assert.deepStrictEqual(
                  providers,
                  [ModuleId.make("sql-required")],
                  `${strategy._tag} ${targetKey}`,
                );
                yield* blueprints.resolve(selection, config);
              }
            }
          }),
      );
    },
  );
});

describe("RecipeResolver with the official catalog", () => {
  const testConfigFields = {
    name: "recipe-app",
    runtime: { _tag: "bun" },
    typescript: "7",
    monorepo: "vite-plus",
    lint: "oxlint",
    format: "oxfmt",
    test: "vitest",
  } as const;

  const testConfig = new StackConfig(testConfigFields);

  const makeTestLayer = (defaults: StackConfig) =>
    RecipeResolver.layer.pipe(
      Layer.provide(OfficialCatalogLayer),
      Layer.provide(Layer.succeed(StackConfigDefaults, defaults)),
    );

  const TestLayer = makeTestLayer(testConfig);

  const modulesForTarget = (targets: Selection["targets"], targetKey: string) =>
    targets
      .find((target) => target.identity.toKey() === targetKey)
      ?.modules.map((module) => module.id);

  const assertTargetModules = (
    selection: Selection,
    targetKey: string,
    moduleIds: ReadonlyArray<ModuleId>,
  ) => {
    assert.deepStrictEqual(
      modulesForTarget(selection.targets, targetKey),
      moduleIds,
    );
  };

  describe("resolve", () => {
    it.effect("should select the Nx workspace module when configured", () =>
      Effect.gen(function* () {
        const service = yield* RecipeResolver;

        const config = new StackConfig({
          ...testConfigFields,
          monorepo: "nx",
        });

        const selection = yield* service.resolve(
          { targets: [] },
          {
            config,
            providerStrategy: { _tag: "fail-on-ambiguous" },
          },
        );

        assertTargetModules(selection, ".", [
          ModuleId.make("workspace-typescript-7"),
          ModuleId.make("workspace-monorepo-nx"),
          ModuleId.make("workspace-quality-oxlint"),
          ModuleId.make("workspace-quality-oxfmt"),
          ModuleId.make("workspace-test-vitest"),
        ]);
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("should select the Vite+ workspace module when configured", () =>
      Effect.gen(function* () {
        const service = yield* RecipeResolver;

        const config = new StackConfig({
          ...testConfigFields,
          monorepo: "vite-plus",
        });

        const selection = yield* service.resolve(
          { targets: [] },
          {
            config,
            providerStrategy: { _tag: "fail-on-ambiguous" },
          },
        );

        assertTargetModules(selection, ".", [
          ModuleId.make("workspace-typescript-7"),
          ModuleId.make("workspace-monorepo-vite-plus"),
          ModuleId.make("workspace-quality-oxlint"),
          ModuleId.make("workspace-quality-oxfmt"),
          ModuleId.make("workspace-test-vitest"),
        ]);
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect(
      "should return a Selection when recipe targets are requested",
      () =>
        Effect.gen(function* () {
          const service = yield* RecipeResolver;

          const selection = yield* service.resolve(
            {
              targets: [
                {
                  target: new TargetIdentity({
                    kind: TargetKind.make("server"),
                    name: "api",
                  }),
                  modules: [ModuleId.make("server-http-api")],
                },
                {
                  target: new TargetIdentity({
                    kind: TargetKind.make("package-db"),
                    name: "db",
                  }),
                  modules: [ModuleId.make("package-db-postgres")],
                },
              ],
            },
            {
              config: testConfig,
              providerStrategy: { _tag: "fail-on-ambiguous" },
            },
          );

          assertTargetModules(selection, "server/api", [
            ModuleId.make("server-http-api"),
          ]);
          assertTargetModules(selection, "package-db/db", [
            ModuleId.make("package-db-postgres"),
          ]);
        }).pipe(Effect.provide(TestLayer)),
    );

    it.effect(
      "should seed workspace modules when StackConfig defines workspace tooling",
      () =>
        Effect.gen(function* () {
          const service = yield* RecipeResolver;

          const selection = yield* service.resolve(
            {
              targets: [
                {
                  target: new TargetIdentity({
                    kind: TargetKind.make("server"),
                    name: "api",
                  }),
                  modules: [ModuleId.make("server-http-api")],
                },
                {
                  target: new TargetIdentity({
                    kind: TargetKind.make("package-db"),
                    name: "db",
                  }),
                  modules: [ModuleId.make("package-db-postgres")],
                },
              ],
            },
            {
              config: testConfig,
              providerStrategy: { _tag: "fail-on-ambiguous" },
            },
          );

          assertTargetModules(selection, ".", [
            ModuleId.make("workspace-typescript-7"),
            ModuleId.make("workspace-monorepo-vite-plus"),
            ModuleId.make("workspace-quality-oxlint"),
            ModuleId.make("workspace-quality-oxfmt"),
            ModuleId.make("workspace-test-vitest"),
          ]);
        }).pipe(Effect.provide(TestLayer)),
    );

    it.effect(
      "should select the TypeScript 6 workspace module when overridden",
      () =>
        Effect.gen(function* () {
          const service = yield* RecipeResolver;

          const config = new StackConfig({
            ...testConfigFields,
            typescript: "6",
          });

          const selection = yield* service.resolve(
            { targets: [] },
            {
              config,
              providerStrategy: { _tag: "fail-on-ambiguous" },
            },
          );

          assertTargetModules(selection, ".", [
            ModuleId.make("workspace-typescript-6"),
            ModuleId.make("workspace-monorepo-vite-plus"),
            ModuleId.make("workspace-quality-oxlint"),
            ModuleId.make("workspace-quality-oxfmt"),
            ModuleId.make("workspace-test-vitest"),
          ]);
        }).pipe(Effect.provide(TestLayer)),
    );

    it.effect(
      "should select independent lint and format modules when quality tools are configured",
      () =>
        Effect.gen(function* () {
          const service = yield* RecipeResolver;

          const cases = [
            {
              lint: "biome",
              format: "dprint",
              modules: [
                "workspace-quality-biome-lint",
                "workspace-quality-dprint",
              ],
            },
            {
              lint: "biome",
              format: "oxfmt",
              modules: [
                "workspace-quality-biome-lint",
                "workspace-quality-oxfmt",
              ],
            },
            {
              lint: "oxlint",
              format: "oxfmt",
              modules: ["workspace-quality-oxlint", "workspace-quality-oxfmt"],
            },
          ] as const;

          yield* Effect.forEach(cases, ({ lint, format, modules }) =>
            service
              .resolve(
                { targets: [] },
                {
                  config: new StackConfig({
                    ...testConfigFields,
                    lint,
                    format,
                  }),
                  providerStrategy: { _tag: "fail-on-ambiguous" },
                },
              )
              .pipe(
                Effect.tap((selection) =>
                  Effect.sync(() =>
                    assertTargetModules(selection, ".", [
                      ModuleId.make("workspace-typescript-7"),
                      ModuleId.make("workspace-monorepo-vite-plus"),
                      ...modules.map((module) => ModuleId.make(module)),
                      ModuleId.make("workspace-test-vitest"),
                    ]),
                  ),
                ),
              ),
          );
        }).pipe(Effect.provide(TestLayer)),
    );

    it.effect(
      "should add workspace target modules when the recipe explicitly targets the workspace",
      () =>
        Effect.gen(function* () {
          const service = yield* RecipeResolver;

          const selection = yield* service.resolve(
            {
              targets: [
                {
                  target: new TargetIdentity({
                    kind: TargetKind.make("workspace"),
                    name: "recipe-app",
                  }),
                  modules: [ModuleId.make("workspace-devenv-git")],
                },
              ],
            },
            {
              config: testConfig,
              providerStrategy: { _tag: "fail-on-ambiguous" },
            },
          );

          assertTargetModules(selection, ".", [
            ModuleId.make("workspace-typescript-7"),
            ModuleId.make("workspace-monorepo-vite-plus"),
            ModuleId.make("workspace-quality-oxlint"),
            ModuleId.make("workspace-quality-oxfmt"),
            ModuleId.make("workspace-test-vitest"),
            ModuleId.make("workspace-devenv-git"),
          ]);
        }).pipe(Effect.provide(TestLayer)),
    );

    it.effect(
      "should normalize workspace target names when explicit workspace modules are requested",
      () =>
        Effect.gen(function* () {
          const service = yield* RecipeResolver;

          const selection = yield* service.resolve(
            {
              targets: [
                {
                  target: new TargetIdentity({
                    kind: TargetKind.make("workspace"),
                    name: "some-other-project-name",
                  }),
                  modules: [ModuleId.make("workspace-devenv-git")],
                },
              ],
            },
            {
              config: testConfig,
              providerStrategy: { _tag: "fail-on-ambiguous" },
            },
          );

          assert.deepStrictEqual(
            selection.targets.map((target) => target.identity.toKey()),
            ["."],
          );
          assert.strictEqual(
            selection.targets[0]?.identity.toPackageName(),
            testConfig.name,
          );
          assertTargetModules(selection, ".", [
            ModuleId.make("workspace-typescript-7"),
            ModuleId.make("workspace-monorepo-vite-plus"),
            ModuleId.make("workspace-quality-oxlint"),
            ModuleId.make("workspace-quality-oxfmt"),
            ModuleId.make("workspace-test-vitest"),
            ModuleId.make("workspace-devenv-git"),
          ]);
        }).pipe(Effect.provide(TestLayer)),
    );

    it.effect(
      "should dedupe workspace modules when StackConfig and recipe targets overlap",
      () =>
        Effect.gen(function* () {
          const service = yield* RecipeResolver;

          const selection = yield* service.resolve(
            {
              targets: [
                {
                  target: new TargetIdentity({
                    kind: TargetKind.make("workspace"),
                    name: "recipe-app",
                  }),
                  modules: [
                    ModuleId.make("workspace-quality-oxlint"),
                    ModuleId.make("workspace-quality-oxfmt"),
                    ModuleId.make("workspace-devenv-git"),
                    ModuleId.make("workspace-devenv-git"),
                  ],
                },
              ],
            },
            {
              config: testConfig,
              providerStrategy: { _tag: "fail-on-ambiguous" },
            },
          );

          assertTargetModules(selection, ".", [
            ModuleId.make("workspace-typescript-7"),
            ModuleId.make("workspace-monorepo-vite-plus"),
            ModuleId.make("workspace-quality-oxlint"),
            ModuleId.make("workspace-quality-oxfmt"),
            ModuleId.make("workspace-test-vitest"),
            ModuleId.make("workspace-devenv-git"),
          ]);
        }).pipe(Effect.provide(TestLayer)),
    );

    it.effect(
      "should use catalog defaults when app target names are empty",
      () =>
        Effect.gen(function* () {
          const service = yield* RecipeResolver;

          const selection = yield* service.resolve(
            {
              targets: [
                {
                  target: new TargetIdentity({
                    kind: TargetKind.make("client-react"),
                    name: "",
                  }),
                  modules: [ModuleId.make("client-react-http-api")],
                },
                {
                  target: new TargetIdentity({
                    kind: TargetKind.make("server"),
                    name: "",
                  }),
                  modules: [ModuleId.make("server-http-api")],
                },
              ],
            },
            {
              config: testConfig,
              providerStrategy: { _tag: "fail-on-ambiguous" },
            },
          );

          assertTargetModules(selection, "client-react/", [
            ModuleId.make("client-react-http-api"),
          ]);
          assertTargetModules(selection, "server/", [
            ModuleId.make("server-http-api"),
          ]);
        }).pipe(Effect.provide(TestLayer)),
    );

    it.effect(
      "should return only the configured workspace when the recipe has no targets",
      () =>
        Effect.gen(function* () {
          const service = yield* RecipeResolver;

          const selection = yield* service.resolve(
            { targets: [] },
            {
              config: testConfig,
              providerStrategy: { _tag: "fail-on-ambiguous" },
            },
          );

          assert.deepStrictEqual(
            selection.targets.map((target) => target.identity.toKey()),
            ["."],
          );
          assertTargetModules(selection, ".", [
            ModuleId.make("workspace-typescript-7"),
            ModuleId.make("workspace-monorepo-vite-plus"),
            ModuleId.make("workspace-quality-oxlint"),
            ModuleId.make("workspace-quality-oxfmt"),
            ModuleId.make("workspace-test-vitest"),
          ]);
        }).pipe(Effect.provide(TestLayer)),
    );

    it.effect(
      "should merge duplicate target specs when they resolve to the same target key",
      () =>
        Effect.gen(function* () {
          const service = yield* RecipeResolver;

          const selection = yield* service.resolve(
            {
              targets: [
                {
                  target: new TargetIdentity({
                    kind: TargetKind.make("server"),
                    name: "api",
                  }),
                  modules: [ModuleId.make("server-http-api")],
                },
                {
                  target: new TargetIdentity({
                    kind: TargetKind.make("server"),
                    name: "api",
                  }),
                  modules: [ModuleId.make("server-http-rpc")],
                },
              ],
            },
            {
              config: testConfig,
              providerStrategy: { _tag: "fail-on-ambiguous" },
            },
          );

          assertTargetModules(selection, "server/api", [
            ModuleId.make("server-http-api"),
            ModuleId.make("server-http-rpc"),
          ]);
        }).pipe(Effect.provide(TestLayer)),
    );

    it.effect(
      "should use the canonical default spelling for equivalent names",
      () =>
        Effect.gen(function* () {
          const service = yield* RecipeResolver;

          const selection = yield* service.resolve(
            {
              targets: [
                {
                  target: new TargetIdentity({
                    kind: TargetKind.make("server"),
                    name: "Api",
                  }),
                  modules: [ModuleId.make("server-http-api")],
                },
                {
                  target: new TargetIdentity({
                    kind: TargetKind.make("server"),
                    name: "api",
                  }),
                  modules: [ModuleId.make("server-http-rpc")],
                },
              ],
            },
            {
              config: testConfig,
              providerStrategy: { _tag: "fail-on-ambiguous" },
            },
          );

          const server = selection.targets.find(
            (target) => target.identity.toKey() === "server/api",
          );

          assert.strictEqual(server?.identity.name, "api");
        }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("should leave module validation for Blueprint resolution", () =>
      Effect.gen(function* () {
        const service = yield* RecipeResolver;

        const selection = yield* service.resolve(
          {
            targets: [
              {
                target: new TargetIdentity({
                  kind: TargetKind.make("server"),
                  name: "api",
                }),
                modules: [
                  ModuleId.make("server-not-real"),
                  ModuleId.make("package-db-postgres"),
                ],
              },
            ],
          },
          {
            config: testConfig,
            providerStrategy: { _tag: "fail-on-ambiguous" },
          },
        );

        assertTargetModules(selection, "server/api", [
          ModuleId.make("server-not-real"),
          ModuleId.make("package-db-postgres"),
        ]);
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("should fail accurately for an unknown unnamed target kind", () =>
      Effect.gen(function* () {
        const service = yield* RecipeResolver;

        const error = yield* Effect.flip(
          service.resolve(
            {
              targets: [
                {
                  target: new TargetIdentity({
                    kind: TargetKind.make("servre"),
                    name: "",
                  }),
                  modules: [ModuleId.make("server-http-api")],
                },
              ],
            },
            {
              config: testConfig,
              providerStrategy: { _tag: "fail-on-ambiguous" },
            },
          ),
        );

        assert.strictEqual(error._tag, "InvalidRecipeSpec");

        if (!Predicate.isTagged(error, "InvalidRecipeSpec")) {
          assert.fail("Expected InvalidRecipeSpec.");
        }

        assert.deepStrictEqual(
          error.issues.map(({ path }) => path),
          [["targets", "target", "kind"]],
        );
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect(
      "should leave required-module dependencies for Blueprint resolution",
      () =>
        Effect.gen(function* () {
          const service = yield* RecipeResolver;

          const selection = yield* service.resolve(
            {
              targets: [
                {
                  target: new TargetIdentity({
                    kind: TargetKind.make("client-react"),
                    name: "web",
                  }),
                  modules: [ModuleId.make("client-react-http-api")],
                },
              ],
            },
            {
              config: testConfig,
              providerStrategy: { _tag: "fail-on-ambiguous" },
            },
          );

          assertTargetModules(selection, "client-react/web", [
            ModuleId.make("client-react-http-api"),
          ]);
          assert.strictEqual(
            modulesForTarget(selection.targets, "package/domain"),
            undefined,
          );
        }).pipe(Effect.provide(TestLayer)),
    );

    it.effect(
      "should leave required modules on self for Blueprint resolution",
      () =>
        Effect.gen(function* () {
          const service = yield* RecipeResolver;

          const selection = yield* service.resolve(
            {
              targets: [
                {
                  target: new TargetIdentity({
                    kind: TargetKind.make("cli"),
                    name: "custom",
                  }),
                  modules: [ModuleId.make("cli-command-chat-terminal")],
                },
              ],
            },
            {
              config: testConfig,
              providerStrategy: { _tag: "fail-on-ambiguous" },
            },
          );

          assertTargetModules(selection, "cli/custom", [
            ModuleId.make("cli-command-chat-terminal"),
          ]);
        }).pipe(Effect.provide(TestLayer)),
    );

    it.effect(
      "should leave implied modules for Blueprint/catalog resolution",
      () =>
        Effect.gen(function* () {
          const service = yield* RecipeResolver;

          const selection = yield* service.resolve(
            {
              targets: [
                {
                  target: new TargetIdentity({
                    kind: TargetKind.make("client-react"),
                    name: "web",
                  }),
                  modules: [
                    ModuleId.make("client-react-http-api"),
                    ModuleId.make("server-needs-db"),
                  ],
                },
              ],
            },
            {
              config: testConfig,
              providerStrategy: { _tag: "first-provider" },
            },
          );

          assertTargetModules(selection, "client-react/web", [
            ModuleId.make("client-react-http-api"),
            ModuleId.make("server-needs-db"),
          ]);
          assert.strictEqual(
            modulesForTarget(selection.targets, "server/api"),
            undefined,
          );
          assert.strictEqual(
            modulesForTarget(selection.targets, "package-db/db"),
            undefined,
          );
        }).pipe(Effect.provide(TestLayer)),
    );
  });

  describe("renderCreateCommand", () => {
    it.effect("renders selected telemetry flags in canonical order", () =>
      Effect.gen(function* () {
        const recipes = yield* RecipeResolver;

        const signals = new StackConfig({
          name: "orders",
          runtime: { _tag: "bun" },
          telemetry: { logs: true, metrics: false, traces: true },
        });

        const command = recipes.renderCreateCommand({
          config: signals,
          selection: { targets: [] },
        });

        assert.deepStrictEqual(command.match(/--telemetry [a-z]+/g), [
          "--telemetry traces",
          "--telemetry logs",
        ]);
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect(
      "should keep explicitly selected workspace modules in a copied command",
      () =>
        Effect.gen(function* () {
          const service = yield* RecipeResolver;

          const selection = yield* service.resolve(
            {
              targets: [
                {
                  target: new TargetIdentity({
                    kind: TargetKind.make("workspace"),
                    name: "recipe-app",
                  }),
                  modules: [ModuleId.make("workspace-devenv-nix-flake")],
                },
              ],
            },
            {
              config: testConfig,
              providerStrategy: { _tag: "fail-on-ambiguous" },
            },
          );

          const command = service.renderCreateCommand({
            config: testConfig,
            selection,
          });

          assert.match(
            command,
            / --target workspace\/recipe-app:workspace-devenv-nix-flake(?: |$)/,
          );
        }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("should quote an apostrophe in a copied catalog argument", () =>
      Effect.gen(function* () {
        const service = yield* RecipeResolver;

        const config = yield* Schema.decodeEffect(StackConfig)({
          name: "recipe-app",
          runtime: { _tag: "bun" },
          catalogs: [
            { name: "custom", url: "https://example.test/it's/catalog.json" },
          ],
        });

        const command = service.renderCreateCommand({
          config,
          selection: { targets: [] },
        });

        assert.include(
          command,
          String.raw`--catalog 'custom=https://example.test/it'\''s/catalog.json'`,
        );
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("should copy the production Labs catalog as --catalog labs", () =>
      Effect.gen(function* () {
        const service = yield* RecipeResolver;

        const config = yield* Schema.decodeEffect(StackConfig)({
          name: "recipe-app",
          runtime: { _tag: "bun" },
          catalogs: [
            { name: "official" },
            { name: "labs", url: LABS_CATALOG_URL },
            {
              name: "preview",
              url: "http://localhost:5173/registry/v1/labs.json",
            },
          ],
        });

        const command = service.renderCreateCommand({
          config,
          selection: { targets: [] },
        });

        assert.include(
          command,
          "--catalog official --catalog labs --catalog 'preview=http://localhost:5173/registry/v1/labs.json'",
        );
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect(
      "emits tool flags when effective values differ from the catalog defaults",
      () => {
        const injectedDefaults = new StackConfig({
          name: "injected-defaults",
          runtime: { _tag: "bun" },
          typescript: "6",
          monorepo: "turbo",
          lint: "biome",
          format: "biome",
          test: "vitest",
        });

        return Effect.gen(function* () {
          const service = yield* RecipeResolver;

          const selection = yield* service.resolve(
            { targets: [] },
            {
              config: injectedDefaults,
              providerStrategy: { _tag: "fail-on-ambiguous" },
            },
          );

          assert.strictEqual(
            service.renderCreateCommand({
              config: injectedDefaults,
              selection,
            }),
            "bunx stack-effect@latest create injected-defaults --typescript 6 --monorepo turbo --lint biome --format biome --no-git",
          );
        }).pipe(Effect.provide(makeTestLayer(injectedDefaults)));
      },
    );

    it.effect(
      "should render an explicit monorepo flag when Nx is configured",
      () =>
        Effect.gen(function* () {
          const service = yield* RecipeResolver;

          const config = new StackConfig({
            ...testConfigFields,
            monorepo: "nx",
          });

          const selection = yield* service.resolve(
            { targets: [] },
            {
              config,
              providerStrategy: { _tag: "fail-on-ambiguous" },
            },
          );

          assert.strictEqual(
            service.renderCreateCommand({ config, selection }),
            "bunx stack-effect@latest create recipe-app --monorepo nx --no-git",
          );
        }).pipe(Effect.provide(TestLayer)),
    );

    it.effect(
      "should omit the monorepo flag when Vite+ is configured by default",
      () =>
        Effect.gen(function* () {
          const service = yield* RecipeResolver;

          const config = new StackConfig({
            ...testConfigFields,
            monorepo: "vite-plus",
          });

          const selection = yield* service.resolve(
            { targets: [] },
            {
              config,
              providerStrategy: { _tag: "fail-on-ambiguous" },
            },
          );

          assert.strictEqual(
            service.renderCreateCommand({ config, selection }),
            "bunx stack-effect@latest create recipe-app --no-git",
          );
        }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("should render selected targets as create target flags", () =>
      Effect.gen(function* () {
        const service = yield* RecipeResolver;

        const selection = yield* service.resolve(
          {
            targets: [
              {
                target: new TargetIdentity({
                  kind: TargetKind.make("server"),
                  name: "api",
                }),
                modules: [ModuleId.make("server-http-api")],
              },
              {
                target: new TargetIdentity({
                  kind: TargetKind.make("workspace"),
                  name: "recipe-app",
                }),
                modules: [ModuleId.make("workspace-devenv-git")],
              },
            ],
          },
          {
            config: testConfig,
            providerStrategy: { _tag: "fail-on-ambiguous" },
          },
        );

        assert.strictEqual(
          service.renderCreateCommand({ config: testConfig, selection }),
          "bunx stack-effect@latest create recipe-app --target server/api:server-http-api",
        );
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("should render non-default config flags and --no-git", () =>
      Effect.gen(function* () {
        const service = yield* RecipeResolver;

        const config = new StackConfig({
          name: "node app",
          runtime: { _tag: "node", packageManager: "pnpm" },
          monorepo: "turbo",
          lint: "eslint",
          format: "prettier",
          test: "vitest",
          typescript: "7",
        });

        const selection = yield* service.resolve(
          {
            targets: [
              {
                target: new TargetIdentity({
                  kind: TargetKind.make("client-react"),
                  name: "web",
                }),
                modules: [
                  ModuleId.make("client-react-vite"),
                  ModuleId.make("client-react-chat"),
                ],
              },
            ],
          },
          {
            config,
            providerStrategy: { _tag: "fail-on-ambiguous" },
          },
        );

        const [invocation, ...flags] = service
          .renderCreateCommand({ config, selection })
          .split(" --");

        assert.strictEqual(
          invocation,
          "npx stack-effect@latest create 'node app'",
        );
        assert.sameMembers(flags, [
          "target client-react/web:client-react-vite,client-react-chat",
          "runtime node",
          "package-manager pnpm",
          "monorepo turbo",
          "lint eslint",
          "format prettier",
          "no-git",
        ]);
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("should keep explicit Deno tooling in a copied command", () =>
      Effect.gen(function* () {
        const service = yield* RecipeResolver;

        const config = new StackConfig({
          ...testConfigFields,
          runtime: { _tag: "deno" },
          typescript: "7",
          monorepo: "vite-plus",
          lint: "oxlint",
          format: "oxfmt",
        });

        const selection = yield* service.resolve(
          { targets: [] },
          {
            config,
            providerStrategy: { _tag: "fail-on-ambiguous" },
          },
        );

        const [invocation, ...flags] = service
          .renderCreateCommand({ config, selection })
          .split(" --");

        assert.strictEqual(
          invocation,
          "deno run -A npm:stack-effect@latest create recipe-app",
        );
        assert.sameMembers(flags, [
          "runtime deno",
          "package-manager deno",
          "typescript 7",
          "monorepo vite-plus",
          "lint oxlint",
          "format oxfmt",
          "no-git",
        ]);
      }).pipe(Effect.provide(TestLayer)),
    );
  });
});
