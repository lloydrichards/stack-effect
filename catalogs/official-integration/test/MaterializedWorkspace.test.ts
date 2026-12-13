import { MemoryFileSystem } from "@effect-vfs/memory";
import * as BrowserCrypto from "@effect/platform-browser/BrowserCrypto";
import { assert, describe, it } from "@effect/vitest";
import { OfficialCatalogLayer } from "@repo/catalog-official/service";
import { Apply } from "@repo/domain/Apply";
import { ModuleId, TargetIdentity, TargetKind } from "@repo/domain/Catalog";
import type { Plan } from "@repo/domain/Plan";
import type { RecipeSpec } from "@repo/domain/Recipe";
import { StackConfig } from "@repo/domain/StackConfig";
import { Applier } from "@repo/scaffold/Apply";
import { BlueprintResolver } from "@repo/scaffold/Blueprint";
import { Planner } from "@repo/scaffold/Plan";
import { RecipeResolver } from "@repo/scaffold/Recipe";
import {
  Effect,
  FileSystem,
  Layer,
  Order,
  Path,
  Schema,
  TextDiff,
} from "effect";

/**
 * Materializes official catalog combinations in memory and checks the final
 * repository tree, so a composed file or an incremental add that loses a
 * contribution fails here without host writes. Host E2E tests in
 * `apps/cli/e2e` keep Git, package managers, Finalize scripts, subprocesses,
 * and platform filesystem behavior.
 */

const root = "/repo";

const config = new StackConfig({
  name: "workspace-contract",
  runtime: { _tag: "bun" },
  monorepo: "turbo",
});

const pipeline = Layer.mergeAll(
  RecipeResolver.layer,
  BlueprintResolver.layer,
  Planner.layer,
  Applier.layer,
).pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      Layer.provideMerge(MemoryFileSystem.layer, BrowserCrypto.layer),
      Path.layer,
      OfficialCatalogLayer,
    ),
  ),
);

const web = (...modules: ReadonlyArray<string>) => ({
  target: new TargetIdentity({
    kind: TargetKind.make("client-react"),
    name: "web",
  }),
  modules: modules.map((id) => ModuleId.make(id)),
});

const planTargets = Effect.fn("planTargets")(function* (
  targets: RecipeSpec["targets"],
  projectConfig = config,
) {
  const recipes = yield* RecipeResolver;
  const blueprints = yield* BlueprintResolver;
  const planner = yield* Planner;

  const selection = yield* recipes.resolve(
    { targets },
    { config: projectConfig, providerStrategy: { _tag: "fail-on-ambiguous" } },
  );

  const blueprint = yield* blueprints.resolve(selection, projectConfig);

  return yield* planner.build({
    blueprint,
    config: projectConfig,
    repositoryRoot: root,
  });
});

const plan = (...modules: ReadonlyArray<string>) =>
  planTargets([web(...modules)]);

const apply = (planned: Plan, decisions: Apply["decisions"] = []) =>
  Effect.flatMap(Applier, (applier) =>
    applier.apply({
      apply: new Apply({ plan: planned, decisions }),
      repositoryRoot: root,
    }),
  );

/** Every file under the repository root, keyed by repository path. */
type Tree = ReadonlyMap<string, string>;

const readTree = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  yield* fs.makeDirectory(root, { recursive: true });
  const entries = yield* fs.readDirectory(root, { recursive: true });

  const files = yield* Effect.filter(entries, (path) =>
    Effect.map(fs.stat(`${root}/${path}`), ({ type }) => type === "File"),
  );

  return new Map(
    yield* Effect.forEach(files.toSorted(), (path) =>
      Effect.map(
        fs.readFileString(`${root}/${path}`),
        (contents) => [path, contents] as const,
      ),
    ),
  ) satisfies Tree;
});

const writeFiles = Effect.fnUntraced(function* (
  files: Readonly<Record<string, string>>,
) {
  const fs = yield* FileSystem.FileSystem;

  for (const [path, contents] of Object.entries(files)) {
    const absolute = `${root}/${path}`;
    yield* fs.makeDirectory(absolute.slice(0, absolute.lastIndexOf("/")), {
      recursive: true,
    });
    yield* fs.writeFileString(absolute, contents);
  }
});

type Changes = {
  readonly created: ReadonlyArray<string>;
  readonly modified: ReadonlyArray<string>;
  readonly deleted: ReadonlyArray<string>;
};

const changesBetween = (before: Tree, after: Tree): Changes => ({
  created: [...after.keys()].filter((path) => !before.has(path)),
  modified: [...after.keys()].filter(
    (path) => before.has(path) && before.get(path) !== after.get(path),
  ),
  deleted: [...before.keys()].filter((path) => !after.has(path)),
});

const noChanges: Changes = { created: [], modified: [], deleted: [] };

/** The files Plan promises to change once every conflict has its decision. */
const promisedChanges = (
  planned: Plan,
  decisions: Apply["decisions"] = [],
): Changes => {
  const skipped = new Set(
    decisions.filter(({ value }) => value === "skip").map(({ path }) => path),
  );

  const changed = planned.outcomes.filter(
    ({ path, classification }) =>
      classification !== "unchanged" && !skipped.has(path),
  );

  return {
    created: changed
      .filter(({ classification }) => classification === "create")
      .map(({ path }) => path),
    modified: changed
      .filter(({ classification }) => classification !== "create")
      .map(({ path }) => path),
    deleted: [],
  };
};

const describeChange = (before: Tree, after: Tree, path: string) =>
  TextDiff.unified(
    TextDiff.lines(before.get(path) ?? "", after.get(path) ?? ""),
    { fromFile: path, context: 2 },
  );

/**
 * Fails with each unexpected path and its diff when the workspace changed
 * differently from `expected`.
 */
const assertChanges = (before: Tree, after: Tree, expected: Changes) => {
  const actual = changesBetween(before, after);

  const report = (["created", "modified", "deleted"] as const).flatMap(
    (kind) => {
      const want = new Set(expected[kind]);
      const got = new Set(actual[kind]);

      return [
        ...actual[kind]
          .filter((path) => !want.has(path))
          .map(
            (path) =>
              `unexpectedly ${kind} ${path}\n${describeChange(before, after, path)}`,
          ),
        ...expected[kind]
          .filter((path) => !got.has(path))
          .map((path) => `expected ${path} to be ${kind}`),
      ];
    },
  );

  if (report.length > 0) {
    assert.fail(`Workspace changes differ from Plan:\n\n${report.join("\n")}`);
  }
};

const slotted = (app: string | undefined) =>
  /\{\/\* @slot:components \*\/\}([\s\S]*?)<\//.exec(app ?? "")?.[1] ?? "";

describe("Materialized workspaces with the official catalog", () => {
  it.effect("reports an AGENTS.md conflict while adding the Vitest guide", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = "AGENTS.md";
      const readAgents = fs.readFileString(`${root}/${path}`);

      yield* apply(yield* planTargets([]));
      const initial = yield* readAgents;
      assert.include(initial, "bun run check");
      assert.notInclude(initial, "<!--");

      const edited = initial.replace("bun run check", "bun run team-check");
      yield* writeFiles({ [path]: edited });

      const add = yield* planTargets([
        {
          target: new TargetIdentity({
            kind: TargetKind.make("workspace"),
            name: "root",
          }),
          modules: [ModuleId.make("workspace-test-vitest")],
        },
      ]);

      assert.isTrue(add.conflicts.some((conflict) => conflict.path === path));

      const result = yield* apply(
        add,
        add.conflicts.map((conflict) => ({
          path: conflict.path,
          value: "skip",
        })),
      );

      assert.isEmpty(result.failed);
      assert.strictEqual(yield* readAgents, edited);
      assert.include(
        yield* fs.readFileString(`${root}/.docs/agents/testing.md`),
        '"test": "vitest run"',
      );
      assert.include(
        yield* fs.readFileString(`${root}/.docs/README.md`),
        "[Testing](agents/testing.md)",
      );
    }).pipe(Effect.provide(pipeline)),
  );

  it.effect("fills an empty AGENTS.md and reports no change on replay", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = "AGENTS.md";

      yield* writeFiles({ [path]: "" });
      const planned = yield* planTargets([]);

      assert.isEmpty(planned.conflicts);
      yield* apply(planned);
      assert.include(
        yield* fs.readFileString(`${root}/${path}`),
        "bun run check",
      );

      const replay = yield* planTargets([]);
      assert.strictEqual(
        replay.outcomes.find((outcome) => outcome.path === path)
          ?.classification,
        "unchanged",
      );
    }).pipe(Effect.provide(pipeline)),
  );

  it.effect(
    "composes per-app telemetry across separate adds and preserves it on replay",
    () =>
      Effect.gen(function* () {
        const project = new StackConfig({
          name: config.name,
          runtime: config.runtime,
          telemetry: { metrics: true },
        });

        const foldkit = (...modules: ReadonlyArray<string>) => ({
          target: new TargetIdentity({
            kind: TargetKind.make("client-foldkit"),
            name: "foldkit",
          }),
          modules: modules.map((module) => ModuleId.make(module)),
        });

        const add = Effect.fnUntraced(function* (
          targets: RecipeSpec["targets"],
        ) {
          const planned = yield* planTargets(targets, project);
          assert.isFalse(
            planned.conflicts.some(
              ({ path }) => path === "packages/observability/package.json",
            ),
          );

          const result = yield* apply(
            planned,
            planned.conflicts.map(({ path }) => ({ path, value: "skip" })),
          );

          assert.isEmpty(result.failed);

          return yield* readTree;
        });

        const react = web("client-react-chat", "client-react-ws-presence");

        const folded = foldkit(
          "client-foldkit-chat",
          "client-foldkit-ws-presence",
        );

        const chatSources = [
          "apps/web/src/lib/atoms/chat-atom.ts",
          "apps/foldkit/src/features/chat.ts",
        ];

        const presenceSources = [
          "apps/web/src/lib/web-socket-client.ts",
          "apps/foldkit/src/services/ws-client.ts",
        ];

        const reactChat = "apps/web/src/lib/atoms/chat-atom.ts";
        const foldkitChat = "apps/foldkit/src/features/chat.ts";
        const observer = "packages/observability/src/Chat.ts";

        const plain = yield* add([react, folded]);
        assert.isFalse(plain.has(observer));

        for (const path of [...chatSources, ...presenceSources]) {
          assert.notInclude(plain.get(path), "@repo/observability");
        }

        const chatOnly = yield* add([web("client-react-chat-telemetry")]);
        assert.include(chatOnly.get(reactChat), "@repo/observability/Chat");
        assert.strictEqual(chatOnly.get(foldkitChat), plain.get(foldkitChat));
        assert.include(
          chatOnly.get(observer),
          'Metric.counter("browser.chat.streams"',
        );
        assert.notMatch(chatOnly.get(observer), /react|foldkit/);
        assert.notInclude(chatOnly.get(observer), "Effect.logWarning");

        const browserTelemetry = yield* add([
          web("client-react-ws-presence-telemetry"),
          foldkit(
            "client-foldkit-chat-telemetry",
            "client-foldkit-ws-presence-telemetry",
          ),
        ]);

        for (const path of chatSources) {
          assert.include(
            browserTelemetry.get(path),
            "@repo/observability/Chat",
          );
        }

        for (const path of presenceSources) {
          assert.include(
            browserTelemetry.get(path),
            "@repo/observability/Presence",
          );
        }

        yield* add([
          {
            target: new TargetIdentity({
              kind: TargetKind.make("server"),
              name: "api",
            }),
            modules: [ModuleId.make("server-chat-mcp-telemetry")],
          },
        ]);

        const replay = yield* add([react, folded]);

        for (const path of [...chatSources, ...presenceSources]) {
          assert.strictEqual(replay.get(path), browserTelemetry.get(path));
        }

        const manifest = replay.get("packages/observability/package.json");
        assert.include(manifest, '"./internal/*": null');
        assert.include(manifest, '"./Chat": "./src/Chat.ts"');
        assert.include(manifest, '"./Presence": "./src/Presence.ts"');
        assert.include(manifest, '"./Mcp": "./src/Mcp.ts"');
      }).pipe(Effect.provide(pipeline)),
  );

  it.effect("adds Local Grafana to an edited telemetry guide", () =>
    Effect.gen(function* () {
      const path = "tools/telemetry/compose.telemetry.yaml";
      const guide = ".docs/development/telemetry.md";

      const project = new StackConfig({
        name: config.name,
        runtime: config.runtime,
        monorepo: config.monorepo,
        telemetry: { metrics: true },
      });

      const fs = yield* FileSystem.FileSystem;

      const add = Effect.gen(function* () {
        const planned = yield* planTargets(
          [
            {
              target: new TargetIdentity({
                kind: TargetKind.make("workspace"),
                name: "root",
              }),
              modules: [ModuleId.make("workspace-telemetry-lgtm")],
            },
          ],
          project,
        );

        const result = yield* apply(
          planned,
          planned.conflicts.map(({ path }) => ({ path, value: "skip" })),
        );

        assert.isEmpty(result.failed);

        return { planned, result };
      });

      yield* apply(yield* planTargets([], project));
      const initialGuide = yield* fs.readFileString(`${root}/${guide}`);

      const editedGuide = initialGuide.replace(
        "Run a request or command",
        "Run a staging request or command",
      );

      yield* writeFiles({
        "compose.yaml": "services: {}\n",
        [guide]: editedGuide,
      });
      const before = yield* readTree;
      yield* add;
      const after = yield* readTree;
      assertChanges(before, after, {
        ...noChanges,
        created: [path, "tools/telemetry/telemetry-compose.sh"],
        modified: [guide, "package.json"],
      });

      const manifest = after.get("package.json");
      const withGrafana = after.get(guide) ?? "";

      assert.include(
        manifest,
        '"telemetry:up": "bash tools/telemetry/telemetry-compose.sh up -d --wait"',
      );
      assert.include(
        manifest,
        '"telemetry:down": "bash tools/telemetry/telemetry-compose.sh down"',
      );
      assert.include(withGrafana, "Run a staging request or command");
      assert.include(withGrafana, "## Metrics");
      assert.include(withGrafana, "## Start and stop local Grafana");
      assert.notInclude(withGrafana, "<!-- stack-effect:");
      assert.notInclude(withGrafana, "## Trace an app with Effect DevTools");
      assert.notInclude(withGrafana, "## Find a deployed Worker trace");

      const generated = yield* fs.readFileString(`${root}/${path}`);
      assert.match(generated, /grafana\/otel-lgtm:\d+\.\d+\.\d+/u);
      assert.include(generated, "127.0.0.1:3300:3000");
      assert.include(generated, "127.0.0.1:4318:4318");
      assert.include(generated, "telemetry-data:/data");

      const repeated = yield* add;
      assert.isFalse(
        repeated.planned.conflicts.some((conflict) => conflict.path === path),
      );
      assert.isEmpty(repeated.result.created);
      assert.isEmpty(repeated.result.modified);

      const edited = generated.replace("3300:3000", "4330:3000");
      const note = withGrafana.replace("3300/explore", "4330/explore");
      yield* writeFiles({ [path]: edited, [guide]: note });
      const { planned } = yield* add;
      assert.isTrue(
        planned.conflicts.some((conflict) => conflict.path === path),
      );
      assert.equal(yield* fs.readFileString(`${root}/${path}`), edited);

      const devTools = yield* planTargets([
        web("client-react-devtools"),
        {
          target: new TargetIdentity({
            kind: TargetKind.make("cli"),
            name: "console",
          }),
          modules: [ModuleId.make("cli-devtools")],
        },
        {
          target: new TargetIdentity({
            kind: TargetKind.make("server"),
            name: "api",
          }),
          modules: [ModuleId.make("server-devtools")],
        },
      ]);

      const combined = yield* apply(
        devTools,
        devTools.conflicts.map(({ path }) => ({ path, value: "skip" })),
      );

      assert.isEmpty(combined.failed);
      const updated = yield* fs.readFileString(`${root}/${guide}`);
      assert.include(updated, "4330/explore");
      assert.include(updated, "VITE_DEVTOOLS_URL");
      assert.lengthOf(
        updated.match(/## Trace an app with Effect DevTools/gu) ?? [],
        1,
      );
      assert.notInclude(updated, "## Find a deployed Worker trace");
    }).pipe(Effect.provide(pipeline)),
  );

  for (const [kind, name] of [
    ["server", "api"],
    ["cli", "terminal"],
  ] as const) {
    it.effect(
      `preserves ${kind} Chat MCP capabilities and telemetry across adds`,
      () =>
        Effect.gen(function* () {
          const project = new StackConfig({
            name: config.name,
            runtime: config.runtime,
            monorepo: config.monorepo,
            telemetry: { traces: true, metrics: true, logs: true },
          });

          const add = Effect.fnUntraced(function* (
            ...features: ReadonlyArray<string>
          ) {
            const planned = yield* planTargets(
              [
                {
                  target: new TargetIdentity({
                    kind: TargetKind.make(kind),
                    name,
                  }),
                  modules: features.map((feature) =>
                    ModuleId.make(`${kind}-chat-mcp-${feature}`),
                  ),
                },
              ],
              project,
            );

            const result = yield* apply(
              planned,
              planned.conflicts.map(({ path }) => ({ path, value: "skip" })),
            );

            assert.isEmpty(result.failed);

            return yield* readTree;
          });

          const options = "packages/domain/src/ChatTurnOptions.ts";
          const mcp = `apps/${name}/src/mcp`;
          const binding = `${mcp}/McpPreparation.ts`;
          const sharedObserver = "packages/observability/src/Mcp.ts";

          const initial = yield* add("tools", "prompts");
          assert.include(
            initial.get(options),
            "prompt: Schema.optional(McpPromptSelection)",
          );
          assert.include(
            initial.get(`${mcp}/McpTools.ts`),
            'from "./McpPreparation"',
          );
          assert.include(
            initial.get(`${mcp}/McpPrompts.ts`),
            'from "./McpPreparation"',
          );
          assert.notInclude(initial.get(binding), "@repo/observability/Mcp");
          assert.isFalse(initial.has(sharedObserver));

          const enabled = yield* add("telemetry");
          assert.include(
            enabled.get(binding),
            'from "@repo/observability/Mcp"',
          );
          assert.isTrue(enabled.has(sharedObserver));
          assert.isFalse(enabled.has(`${mcp}/McpResources.ts`));
          assert.strictEqual(
            enabled.get(`${mcp}/McpTools.ts`),
            initial.get(`${mcp}/McpTools.ts`),
          );
          assert.strictEqual(enabled.get(options), initial.get(options));

          const expanded = yield* add("resources");
          assert.include(
            expanded.get(`${mcp}/McpResources.ts`),
            'from "./McpPreparation"',
          );
          assert.include(
            expanded.get(`${mcp}/McpClient.ts`),
            'from "./McpPreparation"',
          );
          assert.strictEqual(expanded.get(binding), enabled.get(binding));
          assert.strictEqual(expanded.get(options), initial.get(options));

          // Older clients used the preparation observer directly when building the connection.
          const fs = yield* FileSystem.FileSystem;
          const client = `${mcp}/McpClient.ts`;
          const installedClient = yield* fs.readFileString(`${root}/${client}`);

          const legacyClient = installedClient
            .replace(
              "observeMcpClient, observeMcpPreparation",
              "mcpClientFailure, observeMcpPreparation",
            )
            .replace(
              ".pipe(observeMcpClient)",
              '.pipe((client) => Layer.effectContext(Layer.build(client).pipe(observeMcpPreparation("connection/initialize", mcpClientFailure))))',
            );

          const installedBinding = initial.get(binding) ?? "";

          const legacyBinding = installedBinding.replace(
            "export const observeMcpClient = identity;\n",
            "",
          );

          assert.notInclude(legacyClient, "observeMcpClient");
          assert.notInclude(legacyBinding, "observeMcpClient");

          yield* writeFiles({
            [client]: legacyClient,
            [binding]: legacyBinding,
          });
          const legacy = yield* add("resources");
          assert.strictEqual(legacy.get(client), legacyClient);
          assert.strictEqual(legacy.get(binding), legacyBinding);
          assert.include(
            legacy.get(`${mcp}/McpResources.ts`),
            'from "./McpPreparation"',
          );

          const upgraded = yield* add("telemetry");
          assert.include(upgraded.get(client), "observeMcpClient");
          assert.include(
            upgraded.get(binding),
            'from "@repo/observability/Mcp"',
          );
        }).pipe(Effect.provide(pipeline)),
    );
  }

  const telemetrySelections = [
    { name: "no signals", metrics: false, traces: false, logs: false },
    { name: "metrics only", metrics: true, traces: false, logs: false },
    { name: "traces only", metrics: false, traces: true, logs: false },
    { name: "logs only", metrics: false, traces: false, logs: true },
    { name: "all signals", metrics: true, traces: true, logs: true },
  ];

  for (const { name, ...telemetry } of telemetrySelections) {
    it.effect(`generates Hello rate-limit instrumentation with ${name}`, () =>
      Effect.gen(function* () {
        const project = new StackConfig({
          name: config.name,
          runtime: config.runtime,
          monorepo: config.monorepo,
          telemetry,
        });

        const targets = [
          {
            target: new TargetIdentity({
              kind: TargetKind.make("server"),
              name: "api",
            }),
            modules: [ModuleId.make("server-http-api")],
          },
          {
            target: new TargetIdentity({
              kind: TargetKind.make("cloudflare-worker"),
              name: "edge",
            }),
            modules: [ModuleId.make("cloudflare-worker-http")],
          },
        ];

        const result = yield* apply(yield* planTargets(targets, project));
        assert.isEmpty(result.failed);
        const fs = yield* FileSystem.FileSystem;

        const server = yield* fs.readFileString(
          `${root}/apps/api/src/api/HelloRateLimit.ts`,
        );

        const worker = yield* fs.readFileString(
          `${root}/apps/edge/src/HelloRateLimit.ts`,
        );

        assert.equal(worker, server);

        assert.deepEqual(
          {
            metrics: server.includes("hello.rate_limit.decisions"),
            traces: server.includes("Effect.annotateCurrentSpan"),
            logs: server.includes("Hello request rate-limited"),
          },
          telemetry,
        );

        assert.include(server, "Hello rate limiter failed");
      }).pipe(Effect.provide(pipeline)),
    );
  }

  for (const { name, ...telemetry } of telemetrySelections) {
    it.effect(`shares database migration instrumentation with ${name}`, () =>
      Effect.gen(function* () {
        const project = new StackConfig({
          name: config.name,
          runtime: config.runtime,
          telemetry,
        });

        const providers = [
          { name: "sqlite", engine: "sqlite" },
          { name: "postgres", engine: "postgresql" },
        ];

        const targets = providers.map(({ name }) => ({
          target: new TargetIdentity({
            kind: TargetKind.make("package-db"),
            name,
          }),
          modules: [ModuleId.make(`package-db-${name}`)],
        }));

        const result = yield* apply(yield* planTargets(targets, project));
        assert.isEmpty(result.failed);

        const tree = yield* readTree;

        const observer = tree.get(
          "packages/sqlite/src/internal/MigrationTelemetry.ts",
        );

        const enabled = Object.values(telemetry).some(Boolean);
        assert.equal(observer !== undefined, enabled);
        assert.equal(
          tree.get("packages/postgres/src/internal/MigrationTelemetry.ts"),
          observer,
        );

        for (const { name, engine } of providers) {
          const migrations = tree.get(`packages/${name}/src/Migrations.ts`);
          assert.isDefined(migrations);
          assert.equal(
            migrations.includes(`observeMigrations("${engine}")`),
            enabled,
          );
        }

        assert.deepEqual(
          {
            metrics: observer?.includes("db.migrations.duration") ?? false,
            traces: observer?.includes("Effect.withSpan") ?? false,
            logs: observer?.includes("Database migrations failed") ?? false,
          },
          telemetry,
        );
      }).pipe(Effect.provide(pipeline)),
    );
  }

  it.effect("merges the selected modules' Effect API entries across adds", () =>
    Effect.gen(function* () {
      const path = "packages/config-typescript/base.json";
      const fs = yield* FileSystem.FileSystem;

      const ts7 = new StackConfig({
        name: config.name,
        runtime: config.runtime,
        monorepo: "turbo",
        typescript: "7",
      });

      const decodeConfig = Schema.decodeEffect(
        Schema.fromJsonString(
          Schema.Struct({
            compilerOptions: Schema.Struct({
              plugins: Schema.Array(
                Schema.Struct({
                  name: Schema.String,
                  allowedUnstableApis: Schema.optional(
                    Schema.Array(Schema.String),
                  ),
                }),
              ),
            }),
          }),
        ),
      );

      const allowedApis = (contents: string) =>
        decodeConfig(contents).pipe(
          Effect.map(
            (decoded) =>
              decoded.compilerOptions.plugins.find(
                ({ name }) => name === "@effect/language-service",
              )?.allowedUnstableApis ?? [],
          ),
        );

      const readConfig = fs.readFileString(`${root}/${path}`);
      const first = yield* apply(yield* planTargets([], ts7));
      assert.isEmpty(first.failed);

      const initial = yield* readConfig;
      assert.notInclude(
        yield* allowedApis(initial),
        "effect/http/HttpServerResponse",
      );
      yield* writeFiles({
        [path]: initial.replace(
          '"allowedUnstableApis": [',
          '"allowedUnstableApis": ["example/Client", "example/Client",',
        ),
      });

      const server = [
        {
          target: new TargetIdentity({
            kind: TargetKind.make("server"),
            name: "api",
          }),
          modules: [ModuleId.make("server-http-api-openapi")],
        },
      ];

      const addedPlan = yield* planTargets(server, ts7);
      assert.deepEqual(
        addedPlan.conflicts.map(({ path }) => path),
        ["README.md"],
      );

      const added = yield* apply(
        addedPlan,
        addedPlan.conflicts.map(({ path }) => ({ path, value: "skip" })),
      );

      assert.isEmpty(added.failed);

      const merged = yield* readConfig;
      const allowed = yield* allowedApis(merged);

      assert.includeMembers(
        [...allowed],
        [
          "example/Client",
          "effect/http/HttpServerResponse",
          "effect/http-api/OpenApi",
        ],
      );
      assert.deepEqual(allowed, [...new Set(allowed)].sort(Order.String));

      const repeated = yield* planTargets(server, ts7);
      assert.equal(
        repeated.outcomes.find((outcome) => outcome.path === path)
          ?.classification,
        "unchanged",
      );

      const unrelated = yield* planTargets([], ts7);
      assert.equal(
        unrelated.outcomes.find((outcome) => outcome.path === path)
          ?.classification,
        "unchanged",
      );
    }).pipe(Effect.provide(pipeline)),
  );

  it.effect(
    "creates exactly the planned files with both cards in the shared slot",
    () =>
      Effect.gen(function* () {
        const before = yield* readTree;

        const planned = yield* plan(
          "client-react-http-api",
          "client-react-http-rpc",
        );

        assert.deepStrictEqual(planned.conflicts, []);

        const result = yield* apply(planned);
        const after = yield* readTree;

        assertChanges(before, after, promisedChanges(planned));
        assert.deepStrictEqual(result.failed, []);
        const app = after.get("apps/web/src/app.tsx");
        assert.include(slotted(app), "<RestCard />");
        assert.include(slotted(app), "<RpcCard />");
        assert.include(app, 'from "./components/rest-card"');
        assert.include(app, 'from "./components/rpc-card"');
      }).pipe(Effect.provide(pipeline)),
  );

  it.effect("creates the same tree from the same selection", () =>
    Effect.gen(function* () {
      const materialize = plan(
        "client-react-http-rpc",
        "client-react-http-api",
      ).pipe(
        Effect.flatMap(apply),
        Effect.andThen(readTree),
        Effect.provide(pipeline),
      );

      const [first, second] = [yield* materialize, yield* materialize];

      assertChanges(first, second, noChanges);
    }),
  );

  it.effect(
    "adds a module to an edited project and skips the protected README",
    () =>
      Effect.gen(function* () {
        yield* apply(yield* plan("client-react-http-api"));
        const manifestPath = "apps/web/package.json";
        const tree = yield* readTree;
        const manifest = tree.get(manifestPath) ?? "";
        yield* writeFiles({
          "package.json": (tree.get("package.json") ?? "").replace(
            /"check": "[^"]+"/u,
            '"check": "bun run test"',
          ),
          [manifestPath]: manifest.replace(
            /^\{/u,
            '{\n  "description": "Kept by the user",',
          ),
          "apps/web/src/notes.md": "User notes\n",
        });
        const before = yield* readTree;

        const added = yield* plan(
          "client-react-http-api",
          "client-react-http-rpc",
        );

        // The root README records the initial recipe, so a new module conflicts with it.
        assert.deepStrictEqual(
          added.conflicts.map(({ _tag, path }) => ({ _tag, path })),
          [{ _tag: "completeFile", path: "README.md" }],
        );

        const decisions = added.conflicts.map(({ path }) => ({
          path,
          value: "skip" as const,
        }));

        yield* apply(added, decisions);
        const after = yield* readTree;

        assertChanges(before, after, promisedChanges(added, decisions));
        const app = after.get("apps/web/src/app.tsx");
        assert.include(slotted(app), "<RestCard />");
        assert.include(slotted(app), "<RpcCard />");
        assert.include(
          after.get(manifestPath),
          '"description": "Kept by the user"',
        );
        assert.include(after.get("package.json"), '"check": "bun run test"');
        assert.strictEqual(after.get("README.md"), before.get("README.md"));
        assert.strictEqual(after.get("apps/web/src/notes.md"), "User notes\n");
      }).pipe(Effect.provide(pipeline)),
  );

  for (const [monorepo, policy] of [
    ["turbo", "tools/oxlint.rules.json"],
    ["vite-plus", "tools/oxlint.rules.ts"],
  ] as const) {
    it.effect(`preserves edited ${policy} when adding a target`, () =>
      Effect.gen(function* () {
        const project = new StackConfig({
          name: config.name,
          runtime: config.runtime,
          monorepo,
          lint: "oxlint",
          typescript: "7",
        });

        yield* apply(yield* planTargets([], project));
        const fs = yield* FileSystem.FileSystem;
        const stock = yield* fs.readFileString(`${root}/${policy}`);

        const edited = stock.replace(
          '"eslint/no-console": "error"',
          '"eslint/no-console": "off"',
        );

        assert.notStrictEqual(edited, stock);
        yield* writeFiles({ [policy]: edited });

        const added = yield* planTargets(
          [web("client-react-http-api")],
          project,
        );

        assert.isTrue(added.conflicts.some(({ path }) => path === policy));
        yield* apply(
          added,
          added.conflicts.map(({ path }) => ({ path, value: "skip" })),
        );
        assert.strictEqual(
          yield* fs.readFileString(`${root}/${policy}`),
          edited,
        );
        assert.isTrue(yield* fs.exists(`${root}/apps/web/package.json`));
      }).pipe(Effect.provide(pipeline)),
    );
  }

  it.effect(
    "rebuilds Plan for an unchanged generated project without writes",
    () =>
      Effect.gen(function* () {
        const modules = ["client-react-http-api", "client-react-http-rpc"];
        yield* apply(yield* plan(...modules));
        const before = yield* readTree;

        const replanned = yield* plan(...modules);
        const result = yield* apply(replanned);

        assert.deepStrictEqual(replanned.conflicts, []);
        assert.deepStrictEqual(
          replanned.outcomes
            .filter(({ classification }) => classification !== "unchanged")
            .map(({ path }) => path),
          [],
        );
        assert.deepStrictEqual(
          { created: result.created, modified: result.modified },
          { created: [], modified: [] },
        );
        assertChanges(before, yield* readTree, noChanges);
      }).pipe(Effect.provide(pipeline)),
  );

  it.effect(
    "refuses to plan through a file that sits where a generated directory belongs",
    () =>
      Effect.gen(function* () {
        yield* writeFiles({ "apps/web/src/components": "not a directory\n" });
        const before = yield* readTree;

        const failure = yield* Effect.flip(plan("client-react-http-api"));

        assert.strictEqual(failure._tag, "PlanError");
        assert.include(failure.message, "apps/web/src/components");
        assertChanges(before, yield* readTree, noChanges);
      }).pipe(Effect.provide(pipeline)),
  );
});
