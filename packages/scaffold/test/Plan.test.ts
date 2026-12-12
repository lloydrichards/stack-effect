import { assert, describe, it } from "@effect/vitest";
import { OfficialCatalogLayer } from "@repo/catalog-official/service";
import { CatalogReader } from "@repo/catalog/Catalog";
import { ModuleId, TargetKey, type Contribution } from "@repo/domain/Catalog";
import { type Plan, type PlanOutcome, RepositoryPath } from "@repo/domain/Plan";
import { StackConfig } from "@repo/domain/StackConfig";
import { BlueprintResolver } from "@repo/scaffold/Blueprint";
import { ContributionResolver } from "@repo/scaffold/Plan";
import { Effect, FileSystem, Layer, Schema } from "effect";
import {
  app,
  apply,
  capture,
  config,
  decideAll,
  exists,
  module,
  pipelineLayer,
  plan,
  readFile,
  repositoryRoot,
  selected,
  selection,
  target,
  testPipeline,
  withFault,
  writeFiles,
} from "./fixtures/scaffold";

describe("ContributionResolver", () => {
  const catalog = CatalogReader.fromFragments([
    {
      targets: [
        target("workspace", {
          contributions: [
            {
              _tag: "file",
              path: " {{stack:targetPath}} ",
              contents: "omit me",
            },
            {
              _tag: "file",
              path: " {{stack:targetPath}}/root.txt  ",
              contents: "root",
            },
          ],
        }),
        target("package"),
      ],
      modules: [
        module("demo-preset", "workspace", {
          dependencies: [
            {
              _tag: "required-target",
              identity: selected("package", "backend").identity,
              role: "backend",
            },
            {
              _tag: "required-target",
              identity: selected("package", "frontend").identity,
              role: "frontend",
            },
          ],
          contributions: [
            {
              _tag: "file",
              path: "{{stack:targetPath}}/roles.txt",
              contents:
                "{{stack:dependencyPackage=demo-preset/backend}} {{stack:dependencyPackage=demo-preset/frontend}}",
            },
          ],
        }),
        module("marker", "package", {
          contributions: [
            {
              _tag: "file",
              path: "{{stack:targetPath}}/marker.txt",
              contents: "{{stack:targetName}}",
            },
            {
              _tag: "pkg-json-entry",
              path: "{{stack:targetPath}}/package.json",
              field: "scripts",
              name: " check ",
              value: "bun test",
            },
          ],
        }),
      ],
    },
  ]);

  const layer = Layer.mergeAll(
    BlueprintResolver.layer,
    ContributionResolver.layer,
  ).pipe(Layer.provide(catalog));

  it.effect("binds two roles of the same kind independently", () =>
    Effect.gen(function* () {
      const blueprints = yield* BlueprintResolver;
      const resolver = yield* ContributionResolver;
      const workspace = selected("workspace", "demo", "demo-preset");
      const backend = selected("package", "new-backend").identity;

      const blueprint = yield* blueprints.resolve(
        {
          ...selection(workspace),
          bindings: [
            {
              owner: workspace.identity,
              moduleId: ModuleId.make("demo-preset"),
              role: "backend",
              target: backend,
            },
          ],
        },
        config,
      );

      const result = yield* resolver.resolve(blueprint, config);

      const preset = result.modules.find(
        ({ moduleId }) => moduleId === "demo-preset",
      );

      assert.includeDeepMembers(
        [...(preset?.contributions ?? [])],
        [
          {
            _tag: "file",
            path: "roles.txt",
            contents: "@repo/new-backend @repo/frontend",
            conflictOnModify: undefined,
          },
        ],
      );
      assert.includeMembers(
        blueprint.edges
          .filter(({ role }) => role !== undefined)
          .map(({ to }) => to),
        ["package/new-backend", "package/frontend"],
      );
    }).pipe(Effect.provide(layer)),
  );

  it.effect(
    "should resolve paths in the owning target and omit empty file paths",
    () =>
      Effect.gen(function* () {
        const blueprints = yield* BlueprintResolver;
        const resolver = yield* ContributionResolver;
        const workspace = selected("workspace", "demo");
        const library = selected("package", "tools/parser", "marker");

        const blueprint = yield* blueprints.resolve(
          selection(workspace, library),
          config,
        );

        const result = yield* resolver.resolve(blueprint, config);

        assert.deepStrictEqual(
          result.targets.map(({ targetKey, contributions }) => ({
            targetKey,
            paths: contributions.map(({ path }) => path),
          })),
          [
            { targetKey: workspace.identity.toKey(), paths: ["root.txt"] },
            { targetKey: library.identity.toKey(), paths: [] },
          ],
        );
        assert.lengthOf(result.modules, 1);
        const [attached] = result.modules;
        assert.equal(attached?.targetKey, library.identity.toKey());
        assert.equal(attached?.moduleId, "marker");
        assert.lengthOf(attached?.contributions ?? [], 2);
        assert.include(
          attached?.contributions.find(({ _tag }) => _tag === "file"),
          {
            path: "packages/tools/parser/marker.txt",
            contents: "tools/parser",
          },
        );
        assert.include(
          attached?.contributions.find(({ _tag }) => _tag === "pkg-json-entry"),
          {
            path: "packages/tools/parser/package.json",
            field: "scripts",
            name: "check",
            value: "bun test",
          },
        );
      }).pipe(Effect.provide(layer)),
  );
});

describe("guarded contributions", () => {
  const catalog = CatalogReader.fromFragments([
    {
      targets: [
        target("workspace", {
          contributions: [
            {
              _tag: "file",
              path: "trace.txt",
              when: "telemetryTraces",
              contents: "trace",
            },
            {
              _tag: "file",
              path: "signals.txt",
              contents:
                "{{stack:#if telemetryLogs}}logs{{stack:/if}}{{stack:#if telemetryEnabled}} enabled{{stack:/if}}{{stack:#if noTelemetry}}off{{stack:/if}}",
            },
            {
              _tag: "file",
              path: "main.ts",
              contents: "const layers = Layer.mergeAll();\n",
            },
          ],
        }),
      ],
      modules: [
        module("instrument", "workspace", {
          contributions: [
            {
              _tag: "file",
              when: "telemetryMetrics",
              path: "metrics.ts",
              contents: "export const Metrics = {};",
            },
            {
              _tag: "ts-call-arg",
              when: "telemetryMetrics",
              path: "main.ts",
              targetVariable: "layers",
              functionName: "Layer.mergeAll",
              argument: "Metrics",
              import: {
                moduleSpecifier: "./metrics",
                namedImports: ["Metrics"],
              },
            },
          ],
        }),
      ],
    },
  ]);

  const cases = [false, true].flatMap((traces) =>
    [false, true].flatMap((metrics) =>
      [false, true].map((logs) => ({ traces, metrics, logs })),
    ),
  );

  it.effect.each(cases)(
    "renders target and module edits for traces=$traces metrics=$metrics logs=$logs",
    (telemetry) =>
      Effect.gen(function* () {
        const planned = yield* plan(
          selection(selected("workspace", "demo", "instrument")),
          {
            config: new StackConfig({
              name: "demo",
              runtime: { _tag: "bun" },
              telemetry,
            }),
          },
        );

        yield* apply(planned);
        const main = yield* readFile("main.ts");
        assert.strictEqual(yield* exists("trace.txt"), telemetry.traces);
        assert.strictEqual(yield* exists("metrics.ts"), telemetry.metrics);
        assert.strictEqual(
          main.includes('from "./metrics"'),
          telemetry.metrics,
        );
        assert.strictEqual(
          main.includes("Layer.mergeAll(Metrics)"),
          telemetry.metrics,
        );
        const enabled = telemetry.traces || telemetry.metrics || telemetry.logs;
        assert.strictEqual(
          yield* readFile("signals.txt"),
          (telemetry.logs ? "logs" : "") + (enabled ? " enabled" : "off"),
        );
      }).pipe(Effect.provide(pipelineLayer(catalog))),
  );
});

describe("ContributionResolver forEach", () => {
  const catalog = CatalogReader.fromFragments([
    {
      targets: [
        target("server"),
        target("page", { requiredModules: [ModuleId.make("page-connect")] }),
      ],
      modules: [
        module("page-connect", "page", {
          dependencies: [
            {
              _tag: "required-module",
              target: selected("server", "").identity,
              role: "server",
              moduleId: ModuleId.make("server-view"),
            },
          ],
        }),
        module("server-view", "server", {
          dependencies: [
            {
              _tag: "required-target",
              identity: selected("page", "").identity,
              role: "view",
              fromModule: ModuleId.make("page-connect"),
              cardinality: "many",
            },
          ],
          contributions: [
            {
              _tag: "file",
              forEach: "view",
              path: "{{stack:targetPath}}/views/{{stack:connectionIdentifier}}.ts",
              contents: "{{stack:dependencyPackage=server-view/view}}",
            },
            {
              _tag: "ts-call-arg",
              forEach: "view",
              path: "{{stack:targetPath}}/index.ts",
              targetVariable: "layers",
              functionName: "Layer.mergeAll",
              argument: "{{stack:connectionIdentifier}}View",
              import: {
                moduleSpecifier: "./views/{{stack:connectionIdentifier}}",
                namedImports: ["{{stack:connectionIdentifier}}View"],
              },
            },
            {
              _tag: "ts-object-field",
              forEach: "view",
              path: "{{stack:targetPath}}/index.ts",
              targetVariable: "cfg",
              functionName: "defineViews",
              field: "{{stack:connectionIdentifier}}",
              value: '"{{stack:dependencyPackage=server-view/view}}"',
            },
          ],
        }),
      ],
    },
  ]);

  const layer = Layer.mergeAll(
    BlueprintResolver.layer,
    ContributionResolver.layer,
  ).pipe(Layer.provide(catalog));

  const serverView = Effect.fnUntraced(function* (
    pages: ReadonlyArray<string>,
  ) {
    const blueprints = yield* BlueprintResolver;
    const resolver = yield* ContributionResolver;

    const blueprint = yield* blueprints.resolve(
      selection(...pages.map((name) => selected("page", name))),
      config,
    );

    const result = yield* resolver.resolve(blueprint, config);

    return { blueprint, result };
  });

  it.effect("repeats a contribution once per connected target", () =>
    Effect.gen(function* () {
      const { blueprint, result } = yield* serverView(["admin", "shop-2"]);
      assert.deepStrictEqual(
        blueprint.nodes
          .filter(({ _tag }) => _tag === "target")
          .map(({ id }) => id)
          .filter((id) => id.startsWith("server/")),
        ["server/"],
      );

      const view = result.modules.find(
        ({ moduleId }) => moduleId === "server-view",
      );

      assert.deepStrictEqual(view?.contributions, [
        {
          _tag: "file",
          path: "apps/server/views/Admin.ts",
          contents: "page-admin",
          conflictOnModify: undefined,
        },
        {
          _tag: "file",
          path: "apps/server/views/Shop_2.ts",
          contents: "page-shop-2",
          conflictOnModify: undefined,
        },
        {
          _tag: "ts-call-arg",
          path: "apps/server/index.ts",
          targetVariable: "layers",
          functionName: "Layer.mergeAll",
          argument: "AdminView",
          import: {
            moduleSpecifier: "./views/Admin",
            namedImports: ["AdminView"],
          },
        },
        {
          _tag: "ts-call-arg",
          path: "apps/server/index.ts",
          targetVariable: "layers",
          functionName: "Layer.mergeAll",
          argument: "Shop_2View",
          import: {
            moduleSpecifier: "./views/Shop_2",
            namedImports: ["Shop_2View"],
          },
        },
        {
          _tag: "ts-object-field",
          path: "apps/server/index.ts",
          targetVariable: "cfg",
          functionName: "defineViews",
          field: "Admin",
          value: '"page-admin"',
        },
        {
          _tag: "ts-object-field",
          path: "apps/server/index.ts",
          targetVariable: "cfg",
          functionName: "defineViews",
          field: "Shop_2",
          value: '"page-shop-2"',
        },
      ]);
    }).pipe(Effect.provide(layer)),
  );

  it.effect("names connected targets apart when digits lead a word", () =>
    Effect.gen(function* () {
      const { result } = yield* serverView(["2-shop", "target-2-shop"]);

      const view = result.modules.find(
        ({ moduleId }) => moduleId === "server-view",
      );

      assert.deepStrictEqual(
        view?.contributions
          .filter(({ _tag }) => _tag === "file")
          .map(({ path }) => path),
        ["apps/server/views/_2Shop.ts", "apps/server/views/Target_2Shop.ts"],
      );
    }).pipe(Effect.provide(layer)),
  );

  it.effect("names an unnamed target apart from one named after its kind", () =>
    Effect.gen(function* () {
      const { result } = yield* serverView(["", "page"]);

      const view = result.modules.find(
        ({ moduleId }) => moduleId === "server-view",
      );

      assert.deepStrictEqual(
        view?.contributions
          .filter(({ _tag }) => _tag === "file")
          .map(({ path }) => path),
        ["apps/server/views/_Page.ts", "apps/server/views/Page.ts"],
      );
    }).pipe(Effect.provide(layer)),
  );

  it.effect("encodes name characters that cannot continue an identifier", () =>
    Effect.gen(function* () {
      const { result } = yield* serverView(["a²"]);

      const view = result.modules.find(
        ({ moduleId }) => moduleId === "server-view",
      );

      assert.deepStrictEqual(
        view?.contributions.flatMap((contribution) =>
          contribution._tag === "ts-call-arg" ? [contribution.argument] : [],
        ),
        ["A__xb2_View"],
      );
    }).pipe(Effect.provide(layer)),
  );

  it.effect("rejects connected targets named alike ignoring case", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(serverView(["a-b-c", "abc"]));
      assert.strictEqual(error._tag, "PlanError");
      assert.include(error.message, "page/a-b-c and page/abc");
      assert.include(error.message, "ABC and Abc");
    }).pipe(Effect.provide(layer)),
  );

  it.effect("rejects a binding for a role that connects many targets", () =>
    Effect.gen(function* () {
      const blueprints = yield* BlueprintResolver;
      const admin = selected("page", "admin");

      const error = yield* Effect.flip(
        blueprints.resolve(
          {
            ...selection(admin),
            bindings: [
              {
                owner: selected("server", "").identity,
                moduleId: ModuleId.make("server-view"),
                role: "view",
                target: admin.identity,
              },
            ],
          },
          config,
        ),
      );

      assert.include(error.message, "Invalid or duplicate target binding");
    }).pipe(Effect.provide(layer)),
  );
});

describe("Planner", () => {
  const officialLayer = pipelineLayer(OfficialCatalogLayer);

  const outcomeAt = (planned: Plan, path: string): PlanOutcome => {
    const outcome = planned.outcomes.find(
      (candidate) => candidate.path === path,
    );

    assert.isDefined(outcome, `Expected a planned outcome for ${path}`);

    return outcome;
  };

  const conflictsAt = (planned: Plan, path: string): ReadonlyArray<object> =>
    planned.conflicts.filter((conflict) => conflict.path === path);

  const operationsAt = (planned: Plan, path: string) => {
    const outcome = outcomeAt(planned, path);
    assert(outcome._tag === "composed", `Expected ${path} to be composed`);

    return outcome.operations;
  };

  const domain = selection(
    selected("package", "domain", "domain-api-contracts"),
  );

  describe("with the official catalog", () => {
    it.effect(
      "only regenerates an inactive exporter on an explicit, reviewed re-add",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({});

          const selectedExporter = selection(
            selected("server", "api", "server-telemetry-otlp"),
          );

          const layer = "apps/api/src/observability/Telemetry.ts";
          const devTools = "apps/api/src/observability/DevTools.ts";
          const entry = "apps/api/src/index.ts";

          const enabled = {
            config: new StackConfig({
              name: config.name,
              runtime: config.runtime,
              telemetry: { traces: true },
            }),
          };

          yield* apply(yield* plan(selectedExporter));
          const stub = yield* readFile(layer);
          assert.include(stub, "export const TelemetryLayer = Layer.empty");
          assert.strictEqual(
            outcomeAt(yield* plan(selectedExporter), layer).classification,
            "unchanged",
          );

          const unrelated = yield* plan(domain, enabled);
          yield* apply(unrelated, decideAll(unrelated, "skip"));
          assert.strictEqual(yield* readFile(layer), stub);

          const custom = "export const DevToolsLayer = myTracer;\n";
          yield* writeFiles({ [devTools]: custom });
          const firstAdd = yield* plan(selectedExporter, enabled);
          assert.strictEqual(
            outcomeAt(firstAdd, layer).classification,
            "conflict",
          );
          assert.strictEqual(
            outcomeAt(firstAdd, devTools).classification,
            "conflict",
          );
          yield* apply(firstAdd, decideAll(firstAdd, "skip"));
          assert.strictEqual(yield* readFile(layer), stub);
          assert.strictEqual(yield* readFile(devTools), custom);

          const review = yield* plan(selectedExporter, enabled);
          yield* apply(review, decideAll(review, "override"));
          assert.include(yield* readFile(layer), "OtlpTracer.layer");
          const repeated = yield* plan(selectedExporter, enabled);
          assert.strictEqual(
            outcomeAt(repeated, layer).classification,
            "unchanged",
          );
          assert.strictEqual(
            outcomeAt(repeated, entry).classification,
            "unchanged",
          );

          yield* writeFiles({ [devTools]: custom });

          for (const telemetry of [{ metrics: true }, { logs: true }]) {
            const scoped = yield* plan(selectedExporter, {
              config: new StackConfig({
                name: config.name,
                runtime: config.runtime,
                telemetry,
              }),
            });

            assert.isFalse(
              scoped.outcomes.some(({ path }) => path === devTools),
            );
          }
        }).pipe(Effect.provide(officialLayer)),
    );

    for (const telemetry of [{}, { metrics: true }, { logs: true }]) {
      it.effect(
        `preserves a custom provider when ${Object.keys(telemetry)[0] ?? "no signal"} is selected, then reviews it for tracing`,
        () =>
          Effect.gen(function* () {
            const path = "apps/api/src/index.ts";

            const exporter = selection(
              selected("server", "api", "server-telemetry-otlp"),
            );

            const options = {
              config: new StackConfig({
                name: config.name,
                runtime: config.runtime,
                telemetry,
              }),
            };

            yield* writeFiles({
              [path]:
                'import { Effect, Layer } from "effect";\nconst main = server.pipe(Layer.unwrap, Layer.launch, Effect.provide(CustomTracer));\n',
            });

            const first = yield* plan(exporter, options);
            assert.strictEqual(outcomeAt(first, path).classification, "modify");
            yield* apply(first);
            const wired = yield* readFile(path);
            assert.match(
              wired,
              /Layer\.launch,\s*Effect\.provide\(TelemetryLayer\),\s*Effect\.provide\(CustomTracer\)/u,
            );
            const repeated = yield* plan(exporter, options);
            assert.strictEqual(
              outcomeAt(repeated, path).classification,
              "unchanged",
            );

            const traces = yield* plan(exporter, {
              config: new StackConfig({
                name: config.name,
                runtime: config.runtime,
                telemetry: { traces: true },
              }),
            });

            assert.strictEqual(
              outcomeAt(traces, path).classification,
              "conflict",
            );
            yield* apply(traces, decideAll(traces, "skip"));
            assert.strictEqual(yield* readFile(path), wired);
          }).pipe(Effect.provide(officialLayer)),
      );
    }

    it.effect(
      "should create target and dependency files that are missing",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({});

          const planned = yield* plan(
            selection(selected("server", "api", "server-http-api")),
          );

          for (const path of [
            "apps/api/src/index.ts",
            "apps/api/src/api/Health.ts",
            "packages/domain/src/Api.ts",
          ]) {
            assert.strictEqual(
              outcomeAt(planned, path).classification,
              "create",
            );
          }
        }).pipe(Effect.provide(officialLayer)),
    );

    it.effect(
      "should plan scaffold-owned files completely and shared files as compositions",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({});
          const planned = yield* plan(domain);

          for (const path of [
            "packages/domain/src/Api.ts",
            "packages/domain/tsconfig.json",
          ]) {
            const outcome = outcomeAt(planned, path);
            assert.strictEqual(outcome._tag, "complete");
            assert.strictEqual(outcome.classification, "create");
          }

          const manifest = operationsAt(
            planned,
            "packages/domain/package.json",
          );

          assert.deepInclude(
            manifest.flatMap((operation) =>
              operation._tag === "json-pkg-exports" ? operation.entries : [],
            ),
            { name: "./Api", value: "./src/Api.ts" },
          );
          assert.deepInclude(
            manifest.flatMap((operation) =>
              operation._tag === "json-pkg-scripts" ? operation.entries : [],
            ),
            { name: "type-check", value: "tsc --noEmit" },
          );
          assert.isFalse(
            planned.outcomes.some(
              (outcome) => outcome.path === "packages/domain/src/index.ts",
            ),
          );
        }).pipe(Effect.provide(officialLayer)),
    );

    it.effect("should plan imports and call arguments a module composes", () =>
      Effect.gen(function* () {
        yield* writeFiles({
          "apps/api/src/index.ts":
            'import { Layer } from "effect";\nconst HttpRpcRouter = Layer.empty;\n',
        });

        const planned = yield* plan(
          selection(selected("server", "api", "server-chat-rpc")),
        );

        const operations = operationsAt(planned, "apps/api/src/index.ts");
        assert.isTrue(
          operations.some(
            (operation) =>
              operation._tag === "ts-add-import" &&
              operation.moduleSpecifier === "./rpc/Chat" &&
              operation.namedImports?.includes("ChatRpcRoutes") === true,
          ),
        );
        assert.isTrue(
          operations.some(
            (operation) =>
              operation._tag === "ts-append-call-arg" &&
              operation.targetVariable === "AllRouters" &&
              operation.functionName === "Layer.mergeAll" &&
              operation.argument === "ChatRpcRoutes",
          ),
        );
      }).pipe(Effect.provide(officialLayer)),
    );

    it.effect(
      "should add the selected presence route to a new server entry point",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({});

          const planned = yield* plan(
            selection(
              selected("server", "api", "server-ws-presence"),
              selected("package", "domain", "domain-ws-contracts"),
              selected("package", "presence", "package-presence-service"),
            ),
          );

          const entryPoint = "apps/api/src/index.ts";
          assert.strictEqual(
            outcomeAt(planned, entryPoint).classification,
            "create",
          );

          yield* apply(planned);
          const written = yield* readFile(entryPoint);
          assert.match(
            written,
            /import\s*\{[^}]*\bPresenceRpcRoutes\b[^}]*\}\s*from ["']\.\/rpc\/Presence["']/,
          );
          assert.match(
            written,
            /AllRouters\s*=\s*Layer\.mergeAll\([^)]*\bPresenceRpcRoutes\b/,
          );
        }).pipe(Effect.provide(officialLayer)),
    );

    for (const { name, path, contents, conflict } of [
      {
        name: "existing manifest exports differ",
        path: "packages/domain/package.json",
        contents:
          '{"name":"@repo/domain","exports":{"./Api":"./src/Other.ts"}}',
        conflict: {
          _tag: "exports",
          name: "./Api",
          contributors: [
            {
              targetKey: TargetKey.make("package/domain"),
              moduleId: ModuleId.make("domain-api-contracts"),
            },
          ],
        },
      },
    ]) {
      it.effect(`should report a conflict when ${name}`, () =>
        Effect.gen(function* () {
          yield* writeFiles({ [path]: contents });
          const planned = yield* plan(domain);

          assert.strictEqual(
            outcomeAt(planned, path).classification,
            "conflict",
          );
          assert.deepInclude(conflictsAt(planned, path), {
            ...conflict,
            path,
          });
        }).pipe(Effect.provide(officialLayer)),
      );
    }

    const ai = selection(
      selected(
        "package-ai",
        "ai",
        "package-ai-core",
        "package-ai-toolkit-datetime",
      ),
    );

    const aiIndex = "packages/ai/src/index.ts";

    it.effect(
      "should expose a module's public entry point as a package.json exports subpath",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({});
          const planned = yield* plan(ai);

          assert.deepInclude(
            operationsAt(planned, "packages/ai/package.json").flatMap(
              (operation) =>
                operation._tag === "json-pkg-exports" ? operation.entries : [],
            ),
            {
              name: "./DateTimeToolkit",
              value: "./src/toolkits/DateTimeToolkit.ts",
            },
          );
          assert.isFalse(
            planned.outcomes.some((outcome) => outcome.path === aiIndex),
          );
        }).pipe(Effect.provide(officialLayer)),
    );

    it.effect(
      "should leave a composed src/index.ts from an earlier scaffold untouched",
      () =>
        Effect.gen(function* () {
          const existing =
            'export * from "./LanguageModel";\nexport * from "./toolkits/DateTimeToolkit";\n';

          yield* writeFiles({ [aiIndex]: existing });
          const planned = yield* plan(ai);

          assert.isFalse(
            planned.outcomes.some((outcome) => outcome.path === aiIndex),
          );
          assert.deepStrictEqual(conflictsAt(planned, aiIndex), []);
          yield* apply(planned);
          assert.strictEqual(yield* readFile(aiIndex), existing);
        }).pipe(Effect.provide(officialLayer)),
    );

    it.effect("should fail when an ancestor path is a file", () =>
      Effect.gen(function* () {
        yield* writeFiles({ "packages/domain": "not a directory" });

        const failure = yield* Effect.flip(plan(domain));

        assert.strictEqual(failure._tag, "PlanError");
        assert.include(failure.message, "packages/domain/");
      }).pipe(Effect.provide(officialLayer)),
    );
  });

  describe("when contributions share a path", () => {
    const manifest = "packages/app/package.json";
    const artifact = "packages/app/src/main.ts";

    const manifestEntry = (
      field: "exports" | "dependencies" | "devDependencies" | "scripts",
      name: string,
      value: string,
    ): Contribution => ({
      _tag: "pkg-json-entry",
      path: manifest,
      field,
      name,
      value,
    });

    const file = (
      contents: string,
      conflictOnModify = false,
    ): Contribution => ({
      _tag: "file",
      path: artifact,
      contents,
      conflictOnModify,
    });

    const call: Contribution = {
      _tag: "ts-call-arg",
      path: artifact,
      targetVariable: "program",
      functionName: "Command.withSubcommands",
      argument: "apiCommand",
      import: { moduleSpecifier: "./api", namedImports: ["apiCommand"] },
    };

    const slot: Contribution = {
      _tag: "jsx-slot",
      path: artifact,
      slotId: "commands",
      content: "<Command />",
    };

    const layerFor = (
      base: ReadonlyArray<Contribution>,
      extra: ReadonlyArray<Contribution>,
    ) =>
      pipelineLayer(
        CatalogReader.fromFragments([
          {
            targets: [target("package")],
            modules: [
              module("base", "package", { contributions: base }),
              module("extra", "package", { contributions: extra }),
            ],
          },
        ]),
      );

    for (const { name, base, extra } of [
      {
        name: "authoritative contents differ",
        base: [file("export const program = 1;\n")],
        extra: [file("export const program = 2;\n")],
      },
      {
        name: "two scripts disagree on one manifest key",
        base: [
          manifestEntry("scripts", "dev", "vite"),
          manifestEntry("scripts", "test", "vitest"),
        ],
        extra: [manifestEntry("scripts", "dev", "node dev.js")],
      },
      {
        name: "two development dependencies disagree on one manifest key",
        base: [manifestEntry("devDependencies", "vitest", "^4.0.0")],
        extra: [manifestEntry("devDependencies", "vitest", "^5.0.0")],
      },
      {
        name: "two exports disagree on one manifest key",
        base: [manifestEntry("exports", "./api", "./src/api.ts")],
        extra: [manifestEntry("exports", "./api", "./src/other.ts")],
      },
      {
        name: "call and slot contributions have no common composition",
        base: [call],
        extra: [slot],
      },
      {
        name: "a seeded call composition also receives a slot",
        base: [file("const program = Command.withSubcommands([]);\n"), call],
        extra: [slot],
      },
    ]) {
      it.effect(`should reject contributed intents when ${name}`, () =>
        Effect.gen(function* () {
          yield* writeFiles({});
          yield* plan(app("base"));
          const failure = yield* Effect.flip(plan(app("base", "extra")));

          assert.strictEqual(failure._tag, "PlanError");
        }).pipe(Effect.provide(layerFor(base, extra))),
      );
    }

    it.effect(
      "groups both missing anchors on a replaced call into one review",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({ [artifact]: "const program = replacement();\n" });
          assert.deepStrictEqual(
            conflictsAt(yield* plan(app("base")), artifact),
            [
              {
                _tag: "compositionTargetNotFound",
                path: artifact,
                targetVariable: "program",
                functionName: "pipe",
                contributors: [{ targetKey: "package/app", moduleId: "base" }],
              },
            ],
          );
        }).pipe(
          Effect.provide(
            layerFor(
              ["start", "end"].map((afterArgument) => ({
                _tag: "ts-call-arg",
                path: artifact,
                targetVariable: "program",
                functionName: "pipe",
                argument: "instrument",
                afterArgument,
                allowFollowingArguments: true,
                import: {
                  moduleSpecifier: "./instrument",
                  namedImports: ["instrument"],
                },
              })),
              [],
            ),
          ),
        ),
    );

    it.effect(
      "requires the known sibling call and import before editing the entry point",
      () =>
        Effect.gen(function* () {
          const source =
            "const services = merge(http, diagnostics);\nconst program = Command.withSubcommands([]);\n";

          for (const [binding, classification] of [
            ['import { diagnostics } from "./diagnostics";', "modify"],
            ['import { custom as diagnostics } from "./custom";', "conflict"],
          ] as const) {
            yield* writeFiles({ [artifact]: binding + "\n" + source });
            const planned = yield* plan(app("base"));
            assert.strictEqual(
              outcomeAt(planned, artifact).classification,
              classification,
            );

            if (classification === "conflict") {
              assert.deepInclude(conflictsAt(planned, artifact)[0], {
                targetVariable: "services",
                functionName: "merge",
              });
            }
          }
        }).pipe(
          Effect.provide(
            layerFor(
              [
                {
                  ...call,
                  requiredCall: {
                    targetVariable: "services",
                    functionName: "merge",
                    argumentLists: [["http", "diagnostics"]],
                    namedImports: { diagnostics: "./diagnostics" },
                  },
                },
              ],
              [],
            ),
          ),
        ),
    );

    it.effect(
      "accepts additional service-free Layers only from the verified Effect binding",
      () =>
        Effect.gen(function* () {
          for (const [bindings, extra, classification] of [
            ['import { Layer } from "effect";', "Layer.empty", "modify"],
            ['import { Layer } from "./custom";', "Layer.empty", "conflict"],
            [
              'import { Layer as Builtin } from "effect"; const Layer = other;',
              "Layer.effectDiscard(startup)",
              "conflict",
            ],
            [
              'import { Layer } from "effect"; import { Services } from "./custom";',
              "Services",
              "conflict",
            ],
            [
              'import { Layer } from "effect"; let setup = Layer.effectDiscard(startup); setup = custom;',
              "setup",
              "conflict",
            ],
          ] as const) {
            yield* writeFiles({
              [artifact]: `${bindings}\nconst services = Layer.mergeAll(http, ${extra});\nconst program = Command.withSubcommands([]);\n`,
            });
            const planned = yield* plan(app("base"));
            assert.strictEqual(
              outcomeAt(planned, artifact).classification,
              classification,
            );
          }
        }).pipe(
          Effect.provide(
            layerFor(
              [
                {
                  ...call,
                  requiredCall: {
                    targetVariable: "services",
                    functionName: "Layer.mergeAll",
                    namedImports: { Layer: "effect" },
                    argumentLists: [["http"]],
                  },
                },
              ],
              [],
            ),
          ),
        ),
    );

    for (const [initial, allowed, expected] of [
      ["http", ["http"], "conflict"],
      ["http", ["http", "custom"], "modify"],
    ] as const) {
      it.effect(
        "checks the sibling after the earlier module edit: " + expected,
        () =>
          Effect.gen(function* () {
            const source =
              "const services = merge(" +
              initial +
              ");\nconst program = Command.withSubcommands([]);\n";

            yield* writeFiles({ [artifact]: source });
            const planned = yield* plan(app("base", "extra"));
            assert.strictEqual(
              outcomeAt(planned, artifact).classification,
              expected,
            );

            if (expected === "conflict") {
              assert.deepInclude(conflictsAt(planned, artifact)[0], {
                _tag: "requiredCallMismatch",
                targetVariable: "services",
                functionName: "merge",
                contributors: [{ targetKey: "package/app", moduleId: "extra" }],
              });
              yield* apply(planned, decideAll(planned, "skip"));
              assert.strictEqual(yield* readFile(artifact), source);
            } else {
              yield* apply(planned);
              const written = yield* readFile(artifact);
              assert.include(written, "merge(http, custom)");
              assert.include(written, "withSubcommands([apiCommand])");
            }
          }).pipe(
            Effect.provide(
              layerFor(
                [
                  {
                    ...call,
                    targetVariable: "services",
                    functionName: "merge",
                    argument: "custom",
                    import: {
                      moduleSpecifier: "./custom",
                      namedImports: ["custom"],
                    },
                  },
                ],
                [
                  {
                    ...call,
                    requiredCall: {
                      targetVariable: "services",
                      functionName: "merge",
                      argumentLists: [allowed],
                    },
                  },
                ],
              ),
            ),
          ),
      );
    }

    const stockContents = "export const program = 1;\n";

    const ifPresent: Contribution = {
      _tag: "file",
      path: artifact,
      contents: stockContents,
      previousContents: "// {{stack:projectName}} previously shipped\n",
      existingOnly: true,
      conflictOnModify: true,
    };

    it.effect(
      "only checks an existing protected file and keeps skipped custom bytes",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({});
          const absent = yield* plan(app("extra"));
          assert.isFalse(absent.outcomes.some(({ path }) => path === artifact));
          assert.isTrue(
            absent.baseline.paths.some(
              (entry) => entry.path === artifact && entry._tag === "missing",
            ),
          );
          yield* apply(absent);
          assert.isFalse(yield* exists(artifact));

          yield* apply(yield* plan(app("base", "extra")));
          assert.strictEqual(yield* readFile(artifact), stockContents);
          assert.strictEqual(
            outcomeAt(yield* plan(app("extra")), artifact).classification,
            "unchanged",
          );

          yield* writeFiles({
            [artifact]: "// test-project previously shipped\n",
          });
          const migration = yield* plan(app("extra"));
          assert.strictEqual(
            outcomeAt(migration, artifact).classification,
            "modify",
          );
          yield* apply(migration);
          assert.strictEqual(yield* readFile(artifact), stockContents);

          const custom = "export const program = 2;\n";
          yield* writeFiles({ [artifact]: custom });
          const guarded = yield* plan(app("extra"));
          assert.deepStrictEqual(conflictsAt(guarded, artifact), [
            {
              _tag: "completeFile",
              path: artifact,
              contributors: [{ targetKey: "package/app", moduleId: "extra" }],
            },
          ]);
          const path = RepositoryPath.make(artifact);
          yield* apply(guarded, [{ path, value: "skip" }]);
          assert.strictEqual(yield* readFile(artifact), custom);
          yield* apply(guarded, [{ path, value: "override" }]);
          assert.strictEqual(yield* readFile(artifact), stockContents);
        }).pipe(Effect.provide(layerFor([file(stockContents)], [ifPresent]))),
    );

    for (const { name, first, second } of [
      { name: "is a parent of another", first: "docs", second: "docs/a.md" },
      {
        name: "differs from another only by case",
        first: "README.md",
        second: "readme.md",
      },
    ]) {
      it.effect(`should reject a planned file that ${name}`, () =>
        Effect.gen(function* () {
          yield* writeFiles({});
          const failure = yield* Effect.flip(plan(app("base", "extra")));

          assert.strictEqual(failure._tag, "PlanError");
          assert.include(
            failure.message,
            `packages/app/${first} overlaps planned path packages/app/${second}`,
          );
        }).pipe(
          Effect.provide(
            layerFor(
              [
                {
                  _tag: "file",
                  path: `{{stack:targetPath}}/${first}`,
                  contents: "",
                },
              ],
              [
                {
                  _tag: "file",
                  path: `{{stack:targetPath}}/${second}`,
                  contents: "",
                },
              ],
            ),
          ),
        ),
      );
    }

    for (const { name, contribution, existing } of [
      {
        name: "a call argument",
        contribution: call,
        existing: "const program = Command.withSubcommands([]);\n",
      },
      {
        name: "JSX slot content",
        contribution: slot,
        existing: "export const App = () => <>\n{/* @slot:commands */}\n</>;\n",
      },
    ]) {
      it.effect(
        `should plan ${name} that is already composed as unchanged`,
        () =>
          Effect.gen(function* () {
            yield* writeFiles({ [artifact]: existing });
            const first = yield* plan(app("base"));
            assert.strictEqual(
              outcomeAt(first, artifact).classification,
              "modify",
            );
            yield* apply(first);
            const composed = yield* readFile(artifact);

            const replanned = yield* plan(app("base"));

            assert.strictEqual(
              outcomeAt(replanned, artifact).classification,
              "unchanged",
            );
            yield* apply(replanned);
            assert.strictEqual(yield* readFile(artifact), composed);
          }).pipe(Effect.provide(layerFor([contribution], []))),
      );
    }

    it.effect(
      "should plan an already composed file with a byte order mark as unchanged",
      () =>
        Effect.gen(function* () {
          const fileSystem = yield* FileSystem.FileSystem;
          const absolute = `${repositoryRoot}/${artifact}`;
          yield* writeFiles({
            [artifact]: "const program = Command.withSubcommands([]);\n",
          });
          yield* apply(yield* plan(app("base")));
          yield* writeFiles({
            [artifact]: `\uFEFF${yield* readFile(artifact)}`,
          });
          const bytes = yield* fileSystem.readFile(absolute);

          const replanned = yield* plan(app("base"));

          assert.strictEqual(
            outcomeAt(replanned, artifact).classification,
            "unchanged",
          );
          yield* apply(replanned);
          assert.deepStrictEqual(yield* fileSystem.readFile(absolute), bytes);
        }).pipe(Effect.provide(layerFor([call], []))),
    );

    for (const conflictOnModify of [false, true]) {
      it.effect(
        `should plan a ${conflictOnModify ? "protected" : "plain"} file that differs only by a byte order mark as unchanged`,
        () =>
          Effect.gen(function* () {
            yield* writeFiles({
              [artifact]: "\uFEFFexport const program = 1;\n",
            });

            const planned = yield* plan(app("base"));

            assert.strictEqual(
              outcomeAt(planned, artifact).classification,
              "unchanged",
            );
            assert.deepStrictEqual(conflictsAt(planned, artifact), []);
          }).pipe(
            Effect.provide(
              layerFor(
                [file("export const program = 1;\n", conflictOnModify)],
                [],
              ),
            ),
          ),
      );

      it.effect(
        `should replan a ${conflictOnModify ? "protected" : "plain"} file applied from a template with a byte order mark as unchanged`,
        () =>
          Effect.gen(function* () {
            yield* writeFiles({});
            yield* apply(yield* plan(app("base")));

            const replanned = yield* plan(app("base"));

            assert.strictEqual(
              outcomeAt(replanned, artifact).classification,
              "unchanged",
            );
            assert.deepStrictEqual(conflictsAt(replanned, artifact), []);
          }).pipe(
            Effect.provide(
              layerFor(
                [file("\uFEFFexport const program = 1;\n", conflictOnModify)],
                [],
              ),
            ),
          ),
      );
    }

    it.effect(
      "should resolve a file with two byte order marks as host Apply does",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({
            [artifact]: "\uFEFF\uFEFFexport const program = 1;\n",
          });

          const captured = yield* capture(app("base"));
          const resolved = yield* captured.resolve([]);

          assert.strictEqual(
            outcomeAt(captured.plan, artifact).classification,
            "modify",
          );
          assert.deepStrictEqual(resolved.apply.modified, [
            RepositoryPath.make(artifact),
          ]);
        }).pipe(
          Effect.provide(layerFor([file("export const program = 1;\n")], [])),
        ),
    );

    it.effect(
      "should plan a named import beside a namespace import of the same module as modify",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({
            [artifact]:
              'import * as Api from "./api";\n\nconst program = Command.withSubcommands([]);\n',
          });

          const planned = yield* plan(app("base"));

          assert.strictEqual(
            outcomeAt(planned, artifact).classification,
            "modify",
          );
          assert.deepStrictEqual(conflictsAt(planned, artifact), []);
        }).pipe(Effect.provide(layerFor([call], []))),
    );

    const missingCall = [
      {
        _tag: "compositionTargetNotFound",
        path: artifact,
        targetVariable: "program",
        functionName: "Command.withSubcommands",
        contributors: [
          {
            targetKey: TargetKey.make("package/app"),
            moduleId: ModuleId.make("base"),
          },
        ],
      },
    ];

    for (const { name, existing, classification, conflicts } of [
      {
        name: "into an existing anchor",
        existing: "const program = Command.withSubcommands([]);\n",
        classification: "modify",
        conflicts: [],
      },
      {
        name: "into a file without the anchor",
        existing: "const program = Command.make([]);\n",
        classification: "conflict",
        conflicts: missingCall,
      },
      {
        name: "into a file that keeps the call under another name",
        existing: "const app = Command.withSubcommands([]);\n",
        classification: "conflict",
        conflicts: missingCall,
      },
    ] as const) {
      it.effect(`should plan a call ${name} as ${classification}`, () =>
        Effect.gen(function* () {
          yield* writeFiles({ [artifact]: existing });
          const planned = yield* plan(app("base"));

          assert.strictEqual(
            outcomeAt(planned, artifact).classification,
            classification,
          );
          assert.deepStrictEqual(conflictsAt(planned, artifact), conflicts);
        }).pipe(Effect.provide(layerFor([call], []))),
      );
    }

    it.effect(
      "should retain protection when identical file contributions are combined",
      () =>
        Effect.gen(function* () {
          const existing = "export const program = makeUserProgram();\n";
          yield* writeFiles({ [artifact]: existing });

          const unprotected = yield* plan(app("base"));
          const protectedPlan = yield* plan(app("base", "extra"));

          assert.strictEqual(
            outcomeAt(unprotected, artifact).classification,
            "modify",
          );
          assert.strictEqual(
            outcomeAt(protectedPlan, artifact).classification,
            "conflict",
          );
          // Both modules contributed the file, so the conflict names both.
          assert.deepEqual(conflictsAt(protectedPlan, artifact), [
            {
              _tag: "completeFile",
              path: artifact,
              contributors: [
                {
                  targetKey: TargetKey.make("package/app"),
                  moduleId: ModuleId.make("base"),
                },
                {
                  targetKey: TargetKey.make("package/app"),
                  moduleId: ModuleId.make("extra"),
                },
              ],
            },
          ]);
          assert.strictEqual(yield* readFile(artifact), existing);
        }).pipe(
          Effect.provide(
            layerFor(
              [file("export const program = makeProgram();\n")],
              [file("export const program = makeProgram();\n", true)],
            ),
          ),
        ),
    );

    it.effect(
      "should add a compiled export to a manifest with a byte order mark",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({
            [manifest]: `\uFEFF${JSON.stringify({
              name: "@repo/app",
              files: ["dist"],
              scripts: {
                build: "node scripts/clean.mjs && tsc -p tsconfig.build.json",
              },
            })}`,
            "packages/app/tsconfig.build.json": JSON.stringify({
              compilerOptions: {
                outDir: "dist",
                rootDir: "src",
                noEmit: false,
              },
              include: ["src/**/*.ts"],
              exclude: ["dist"],
            }),
          });

          yield* apply(yield* plan(app("base")));

          const written = yield* Schema.decodeEffect(
            Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)),
          )(yield* readFile(manifest));

          assert.deepEqual(written["exports"], { "./api": "./dist/api.js" });
        }).pipe(
          Effect.provide(
            layerFor([manifestEntry("exports", "./api", "./src/api.ts")], []),
          ),
        ),
    );

    const entries = [
      manifestEntry("exports", "./api", "./src/api.ts"),
      manifestEntry("dependencies", "effect", "^4.0.0"),
      manifestEntry("devDependencies", "vitest", "^5.0.0"),
      manifestEntry("scripts", "test", "vitest run"),
    ];

    it.effect(
      "should merge each manifest entry into its own section and preserve user fields",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({
            [manifest]: JSON.stringify({
              name: "@repo/app",
              private: true,
              dependencies: { existing: "^1.0.0" },
              exports: { "./existing": "./src/existing.ts" },
            }),
          });
          const planned = yield* plan(app("base"));
          assert.strictEqual(
            outcomeAt(planned, manifest).classification,
            "modify",
          );
          assert.deepEqual(conflictsAt(planned, manifest), []);

          yield* apply(planned);

          const written = yield* Schema.decodeEffect(
            Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)),
          )(yield* readFile(manifest));

          assert.deepEqual(written, {
            name: "@repo/app",
            private: true,
            exports: {
              "./api": "./src/api.ts",
              "./existing": "./src/existing.ts",
            },
            dependencies: { effect: "^4.0.0", existing: "^1.0.0" },
            devDependencies: { vitest: "^5.0.0" },
            scripts: { test: "vitest run" },
          });

          const repeated = yield* plan(app("base"));
          assert.strictEqual(
            outcomeAt(repeated, manifest).classification,
            "unchanged",
          );
        }).pipe(Effect.provide(layerFor(entries, []))),
    );

    it.effect(
      "should plan manifest additions when an unrelated field overflows a number",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({
            [manifest]: '{"name":"@repo/app","custom":{"limit":1e999}}',
          });
          const planned = yield* plan(app("base"));
          assert.strictEqual(
            outcomeAt(planned, manifest).classification,
            "modify",
          );
          assert.deepEqual(conflictsAt(planned, manifest), []);
        }).pipe(Effect.provide(layerFor(entries, []))),
    );

    for (const { name, existing, conflicts, nested } of [
      {
        name: "the file is invalid JSON",
        existing: "{",
        nested: true,
        conflicts: [
          { _tag: "exports", name: "./api" },
          {
            _tag: "dependencies",
            section: "dependencies",
            name: "effect",
            requiredVersion: "^4.0.0",
          },
          {
            _tag: "dependencies",
            section: "devDependencies",
            name: "vitest",
            requiredVersion: "^5.0.0",
          },
          { _tag: "scripts", name: "test" },
        ],
      },
      {
        name: "one dependency differs",
        existing: '{"name":"@repo/app","devDependencies":{"vitest":"^4.0.0"}}',
        conflicts: [
          {
            _tag: "dependencies",
            section: "devDependencies",
            name: "vitest",
            currentVersion: "^4.0.0",
            requiredVersion: "^5.0.0",
          },
        ],
      },
      {
        name: "a dependency is declared as a URL",
        existing:
          '{"name":"@repo/app","dependencies":{"effect":"https://example.invalid/effect.tgz"}}',
        conflicts: [
          {
            _tag: "dependencies",
            section: "dependencies",
            name: "effect",
            requiredVersion: "^4.0.0",
          },
        ],
      },
      {
        name: "an export section contains a non-string sibling",
        existing:
          '{"name":"@repo/app","exports":{"./api":"./src/api.ts","./invalid":7}}',
        conflicts: [{ _tag: "exports", name: "./api" }],
      },
    ]) {
      const path = nested ? "packages/app/config/package.json" : manifest;

      it.effect(`should identify manifest conflicts when ${name}`, () =>
        Effect.gen(function* () {
          yield* writeFiles({
            [manifest]: '{"name":"@repo/app"}',
            [path]: existing,
          });
          const planned = yield* plan(app("base"));

          assert.strictEqual(
            outcomeAt(planned, path).classification,
            "conflict",
          );
          assert.sameDeepMembers(
            [...conflictsAt(planned, path)],
            conflicts.map((conflict) => ({
              ...conflict,
              path,
              contributors: [
                {
                  targetKey: TargetKey.make("package/app"),
                  moduleId: ModuleId.make("base"),
                },
              ],
            })),
          );
          assert.strictEqual(yield* readFile(path), existing);
        }).pipe(
          Effect.provide(
            layerFor(
              entries.map((entry) => ({ ...entry, path })),
              [],
            ),
          ),
        ),
      );
    }

    it.effect(
      "should name every module that adds a conflicting manifest entry",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({
            [manifest]: '{"name":"@repo/app","scripts":{"test":"jest"}}',
          });
          const planned = yield* plan(app("base", "extra"));

          assert.deepStrictEqual(conflictsAt(planned, manifest), [
            {
              _tag: "scripts",
              path: RepositoryPath.make(manifest),
              name: "test",
              contributors: ["base", "extra"].map((moduleId) => ({
                targetKey: TargetKey.make("package/app"),
                moduleId: ModuleId.make(moduleId),
              })),
            },
          ]);
        }).pipe(
          Effect.provide(
            layerFor(
              [manifestEntry("scripts", "test", "vitest run")],
              [manifestEntry("scripts", "test", "vitest run")],
            ),
          ),
        ),
    );
  });

  describe("with the test catalog", () => {
    it.effect(
      "should capture a deterministic baseline without serializing user file contents",
      () =>
        Effect.gen(function* () {
          const privateContents = "distinctive local file contents";
          yield* writeFiles({
            "packages/app/src/a.txt": "A\n",
            "packages/app/src/b.txt": privateContents,
          });
          const planned = yield* plan(app("pair", "api"));
          assert.deepStrictEqual(yield* plan(app("pair", "api")), planned);

          const encoded = yield* Schema.encodeEffect(
            Schema.fromJsonString(Schema.Unknown),
          )(planned);

          assert.notInclude(encoded, privateContents);

          const tags = new Map<string, string>(
            planned.baseline.paths.map((entry) => [entry.path, entry._tag]),
          );

          assert.strictEqual(planned.baseline.root, repositoryRoot);
          assert.strictEqual(tags.get("packages/app/src"), "directory");
          assert.strictEqual(tags.get("packages/app/src/a.txt"), "file");
          assert.strictEqual(tags.get("packages/app/src/b.txt"), "file");
          assert.strictEqual(tags.get("packages/app/src/Api.ts"), "missing");
          assert.strictEqual(
            outcomeAt(planned, "packages/app/src/a.txt").classification,
            "unchanged",
          );
        }).pipe(Effect.provide(testPipeline)),
    );

    for (const method of ["lstat", "readFile"] as const) {
      it.effect(`should fail when ${method} fails for a planned path`, () =>
        Effect.gen(function* () {
          yield* writeFiles({ "packages/app/src/a.txt": "A\n" });

          const fault = yield* withFault({
            method,
            path: `${repositoryRoot}/packages/app/src/a.txt`,
          });

          const failure = yield* Effect.flip(fault.provide(plan(app("pair"))));

          assert.isTrue(yield* fault.fired);
          assert.strictEqual(failure._tag, "PlanError");
          assert.include(failure.message, "packages/app/src/a.txt");
        }).pipe(Effect.provide(testPipeline)),
      );
    }

    it.effect("should fail when a planned file changes during planning", () =>
      Effect.gen(function* () {
        const path = "packages/app/src/a.txt";
        yield* writeFiles({ [path]: "A\n" });
        yield* plan(app("pair"));

        const fileSystem = yield* FileSystem.FileSystem;
        const absolute = `${repositoryRoot}/${path}`;

        const change = yield* withFault({
          method: "readFile",
          path: absolute,
          before: fileSystem.writeFileString(absolute, "User edit\n"),
          skip: 1,
        });

        const failure = yield* Effect.flip(change.provide(plan(app("pair"))));

        assert.strictEqual(failure._tag, "PlanError");
        assert.include(failure.message, path);
        assert.strictEqual(yield* readFile(path), "User edit\n");
      }).pipe(Effect.provide(testPipeline)),
    );

    it.effect("should fail when a planned file path is a directory", () =>
      Effect.gen(function* () {
        yield* writeFiles({ "packages/app/tsconfig.json/keep": "" });

        const failure = yield* Effect.flip(plan(app("tsconfig")));

        assert.strictEqual(failure._tag, "PlanError");
        assert.include(failure.message, "packages/app/tsconfig.json");
      }).pipe(Effect.provide(testPipeline)),
    );

    it.effect(
      "should report a conflict instead of modifying a protected file",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({ "packages/app/tsconfig.json": "{}\n" });
          const planned = yield* plan(app("tsconfig"));

          assert.deepStrictEqual(planned.conflicts, [
            {
              _tag: "completeFile",
              path: RepositoryPath.make("packages/app/tsconfig.json"),
              contributors: [
                {
                  targetKey: TargetKey.make("package/app"),
                  moduleId: ModuleId.make("tsconfig"),
                },
              ],
            },
          ]);
        }).pipe(Effect.provide(testPipeline)),
    );

    const appFile = "packages/app/src/App.tsx";

    const slotted =
      "export const App = () => <>\n{/* @slot:components */}\n</>;\n";

    const slotContributor = (moduleId: string) => ({
      targetKey: TargetKey.make("package/app"),
      moduleId: ModuleId.make(moduleId),
    });

    const missingSlot = [
      {
        _tag: "jsxSlotTargetNotFound",
        path: appFile,
        slotId: "components",
        // app-shell writes the file, but only the slot module needs the marker.
        contributors: [slotContributor("card-slot")],
      },
    ];

    for (const { name, modules, existing, classification, conflicts } of [
      {
        name: "slot content into an existing marker",
        modules: ["card-slot"],
        existing: slotted,
        classification: "modify",
        conflicts: [],
      },
      {
        name: "slot content into a missing file",
        modules: ["card-slot"],
        existing: undefined,
        classification: "conflict",
        conflicts: missingSlot,
      },
      {
        name: "slot content into a file without the marker",
        modules: ["card-slot"],
        existing: "export const App = () => <></>;\n",
        classification: "conflict",
        conflicts: missingSlot,
      },
      {
        name: "slot content beside marker text outside JSX",
        modules: ["card-slot"],
        existing:
          'const misleading = "{/* @slot:components */}";\nexport const App = () => <main />;\n',
        classification: "conflict",
        conflicts: missingSlot,
      },
      {
        name: "a written file with its slot content",
        modules: ["app-shell", "card-slot"],
        existing: undefined,
        classification: "create",
        conflicts: [],
      },
      {
        name: "a written file over one without the marker",
        modules: ["app-shell", "card-slot"],
        existing: "export const App = () => <></>;\n",
        classification: "conflict",
        conflicts: missingSlot,
      },
      {
        name: "two modules filling one missing marker",
        modules: ["beta-slot", "alpha-slot"],
        existing: "export const App = () => <></>;\n",
        classification: "conflict",
        conflicts: [
          {
            _tag: "jsxSlotTargetNotFound",
            path: appFile,
            slotId: "components",
            contributors: [
              slotContributor("alpha-slot"),
              slotContributor("beta-slot"),
            ],
          },
        ],
      },
    ] as const) {
      it.effect(`should plan ${name} as ${classification}`, () =>
        Effect.gen(function* () {
          yield* writeFiles(
            existing === undefined ? {} : { [appFile]: existing },
          );
          const planned = yield* plan(app(...modules));

          assert.strictEqual(
            outcomeAt(planned, appFile).classification,
            classification,
          );
          assert.deepStrictEqual(conflictsAt(planned, appFile), conflicts);
        }).pipe(Effect.provide(testPipeline)),
      );
    }

    const manifest = "packages/app/package.json";

    const generatedDev =
      "deno run --allow-env --allow-net --allow-read --allow-write src/index.ts";

    it.effect(
      "should keep a generated Deno FFI grant while merging an unrelated dependency",
      () =>
        Effect.gen(function* () {
          const withFfi = generatedDev.replace(
            "--allow-write",
            "--allow-write --allow-ffi",
          );

          yield* writeFiles({
            [manifest]: JSON.stringify({
              name: "@repo/app",
              scripts: { dev: withFfi },
            }),
          });
          const planned = yield* plan(app("deno-dev", "db-dependency"));

          assert.strictEqual(
            outcomeAt(planned, manifest).classification,
            "modify",
          );
          assert.deepStrictEqual(planned.conflicts, []);
          yield* apply(planned);
          const written = yield* readFile(manifest);
          assert.include(written, withFfi);
          assert.include(written, '"@repo/db": "workspace:*"');
        }).pipe(Effect.provide(testPipeline)),
    );

    it.effect(
      "should report a conflict for a custom script with the same name",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({
            [manifest]: JSON.stringify({
              name: "@repo/app",
              scripts: { dev: "deno run --allow-ffi custom.ts" },
            }),
          });
          const planned = yield* plan(app("deno-dev", "db-dependency"));

          assert.deepStrictEqual(planned.conflicts, [
            {
              _tag: "scripts",
              path: RepositoryPath.make(manifest),
              name: "dev",
              // db-dependency also writes this manifest, but only deno-dev adds the script.
              contributors: [
                {
                  targetKey: TargetKey.make("package/app"),
                  moduleId: ModuleId.make("deno-dev"),
                },
              ],
            },
          ]);
        }).pipe(Effect.provide(testPipeline)),
    );

    for (const [path, previous] of [
      ["deno.json", '{"workspace":[],"custom":"old"}'],
      ["pnpm-workspace.yaml", "packages: []\nsetting: old\n"],
    ] as const) {
      it.effect(
        `should register members in the proposed ${path} when it conflicts`,
        () =>
          Effect.gen(function* () {
            yield* writeFiles({ [path]: previous });

            const planned = yield* plan(
              selection(
                selected("workspace", "test-project"),
                selected("package", "app", "manifest"),
              ),
            );

            const outcome = outcomeAt(planned, path);
            assert(outcome._tag === "complete");
            assert.strictEqual(outcome.classification, "conflict");
            assert.include(outcome.contents, "packages/app");
            assert.include(outcome.contents, "new");
            assert.notInclude(outcome.contents, "old");
          }).pipe(Effect.provide(testPipeline)),
      );
    }
  });
});
