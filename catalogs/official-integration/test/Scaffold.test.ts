import { MemoryFileSystem } from "@effect-vfs/memory";
import * as BrowserCrypto from "@effect/platform-browser/BrowserCrypto";
import { assert, describe, it, layer } from "@effect/vitest";
import { EFFECT_VERSION } from "@repo/catalog-official/dependencies";
import {
  OfficialCatalogLayer,
  officialCatalogLayerWith,
} from "@repo/catalog-official/service";
import { Apply } from "@repo/domain/Apply";
import {
  DependencyRole,
  ModuleId,
  TargetIdentity,
  TargetKind,
} from "@repo/domain/Catalog";
import { StackConfig } from "@repo/domain/StackConfig";
import { Applier, RecipePreviewer } from "@repo/scaffold/Apply";
import { BlueprintResolver } from "@repo/scaffold/Blueprint";
import { Planner } from "@repo/scaffold/Plan";
import { RecipeResolver } from "@repo/scaffold/Recipe";
import { Effect, FileSystem, Layer, Path, Predicate, Schema } from "effect";

const platform = Layer.merge(
  Layer.provideMerge(MemoryFileSystem.layer, BrowserCrypto.layer),
  Path.layer,
);

const applyLayer = Layer.mergeAll(
  RecipeResolver.layer,
  BlueprintResolver.layer,
  Planner.layer,
  Applier.layer,
).pipe(Layer.provideMerge(Layer.merge(platform, OfficialCatalogLayer)));

describe("Official catalog scaffolding", () => {
  const PackageJsonFromJsonString = Schema.fromJsonString(
    Schema.Struct({
      scripts: Schema.Record(Schema.String, Schema.String),
      devDependencies: Schema.Record(Schema.String, Schema.String),
    }),
  );

  const UnknownFromJsonString = Schema.decodeUnknownSync(
    Schema.fromJsonString(Schema.Json),
  );

  const decodePackageJson = Schema.decodeUnknownSync(PackageJsonFromJsonString);

  const TestLayer = RecipePreviewer.layer.pipe(
    Layer.provide(platform),
    Layer.provide(OfficialCatalogLayer),
  );

  const fileAt =
    (preview: {
      readonly files: ReadonlyArray<{ path: string; contents: string }>;
    }) =>
    (path: string) =>
      preview.files.find((file) => file.path === path)?.contents;

  const previewQualityConfig = Effect.fnUntraced(function* (
    lint: "biome" | "oxlint",
    format: "dprint" | "oxfmt",
  ) {
    const previews = yield* RecipePreviewer;

    return yield* previews.preview({
      config: new StackConfig({
        name: Schema.NonEmptyString.make("quality-app"),
        runtime: { _tag: "bun" },
        monorepo: "turbo",
        lint,
        format,
        test: "vitest",
      }),
      recipe: { targets: [] },
    });
  });

  layer(TestLayer)("RecipePreviewer with the official catalog", (it) => {
    it.effect(
      "should preview SQLite database files when the Deno runtime is selected",
      () =>
        Effect.gen(function* () {
          const previews = yield* RecipePreviewer;

          const preview = yield* previews.preview({
            config: new StackConfig({
              name: Schema.NonEmptyString.make("deno-preview"),
              runtime: { _tag: "deno" },
              typescript: "6",
            }),
            recipe: {
              targets: [
                {
                  target: new TargetIdentity({
                    kind: TargetKind.make("package-db"),
                    name: "db",
                  }),
                  modules: [ModuleId.make("package-db-sqlite")],
                },
              ],
            },
          });

          assert.isDefined(fileAt(preview)("packages/db/src/Database.ts"));

          const baseConfig = fileAt(preview)(
            "packages/config-typescript/base.json",
          );

          assert.include(baseConfig, '"preferSchemaOverJson": "error"');
          assert.notInclude(baseConfig, '"warning"');
        }),
    );

    it.effect(
      "should preserve Biome import organization when dprint formatting is selected",
      () =>
        Effect.gen(function* () {
          const preview = yield* previewQualityConfig("biome", "dprint");
          const fileContents = fileAt(preview);

          const packageJson = decodePackageJson(
            fileContents("package.json") ?? "{}",
          );

          assert.strictEqual(packageJson.scripts["lint"], "biome lint");
          assert.strictEqual(packageJson.scripts["format"], "dprint fmt");
          assert.strictEqual(
            packageJson.scripts["format:check"],
            "dprint check",
          );
          assert.strictEqual(
            packageJson.devDependencies["@biomejs/biome"],
            "2.6.7",
          );
          assert.strictEqual(packageJson.devDependencies["dprint"], "^0.64.3");
          assert.isDefined(fileContents("biome.jsonc"));
          assert.isDefined(fileContents("dprint.json"));
          assert.include(
            fileContents(".vscode/settings.json"),
            '"editor.defaultFormatter": "dprint.dprint"',
          );
          assert.include(
            fileContents(".vscode/settings.json"),
            "source.organizeImports.biome",
          );
        }),
    );

    it.effect(
      "should generate Oxfmt commands and dependency when Oxfmt formatting is selected",
      () =>
        Effect.gen(function* () {
          const preview = yield* previewQualityConfig("biome", "oxfmt");
          const fileContents = fileAt(preview);

          const packageJson = decodePackageJson(
            fileContents("package.json") ?? "{}",
          );

          assert.strictEqual(packageJson.scripts["format"], "oxfmt");
          assert.strictEqual(
            packageJson.scripts["format:check"],
            "oxfmt --check",
          );
          assert.isNotEmpty(packageJson.devDependencies["oxfmt"]);
          assert.isUndefined(fileContents("dprint.json"));
        }),
    );

    it.effect(
      "should configure the Oxc extension when Oxfmt formatting is selected",
      () =>
        Effect.gen(function* () {
          const preview = yield* previewQualityConfig("biome", "oxfmt");
          const fileContents = fileAt(preview);

          assert.include(
            fileContents(".vscode/settings.json"),
            '"editor.defaultFormatter": "oxc.oxc-vscode"',
          );
          assert.include(
            fileContents(".vscode/extensions.json"),
            '"recommendations": ["oxc.oxc-vscode"]',
          );
        }),
    );

    it.effect(
      "should preserve Biome lint configuration when Oxfmt formatting is selected",
      () =>
        Effect.gen(function* () {
          const preview = yield* previewQualityConfig("biome", "oxfmt");
          const fileContents = fileAt(preview);

          const packageJson = decodePackageJson(
            fileContents("package.json") ?? "{}",
          );

          assert.strictEqual(packageJson.scripts["lint"], "biome lint");
          assert.isDefined(fileContents("biome.jsonc"));
          assert.notInclude(fileContents("biome.jsonc"), '"formatter"');
          assert.propertyVal(
            UnknownFromJsonString(fileContents(".oxfmtrc.jsonc") ?? "{}"),
            "sortImports",
            false,
          );
          assert.include(
            fileContents(".vscode/settings.json"),
            "source.organizeImports.biome",
          );
        }),
    );

    it.effect(
      "should omit Biome editor actions when Oxlint and Oxfmt are selected",
      () =>
        Effect.gen(function* () {
          const preview = yield* previewQualityConfig("oxlint", "oxfmt");
          const fileContents = fileAt(preview);

          assert.isUndefined(fileContents("biome.jsonc"));
          assert.notInclude(
            fileContents(".vscode/settings.json"),
            "source.organizeImports.biome",
          );
        }),
    );

    it.effect(
      "should generate standalone Oxlint when monorepo is omitted",
      () =>
        Effect.gen(function* () {
          const previews = yield* RecipePreviewer;

          const preview = yield* previews.preview({
            config: new StackConfig({
              name: Schema.NonEmptyString.make("quality-app"),
              runtime: { _tag: "bun" },
              typescript: "7",
              lint: "oxlint",
            }),
            recipe: { targets: [] },
          });

          const fileContents = fileAt(preview);

          const packageJson = decodePackageJson(
            fileContents("package.json") ?? "{}",
          );

          assert.strictEqual(packageJson.scripts["lint"], "oxlint");
          assert.strictEqual(packageJson.scripts["lint:fix"], "oxlint --fix");
          assert.isNotEmpty(packageJson.devDependencies["oxlint"]);
          assert.isNotEmpty(packageJson.devDependencies["oxlint-tsgolint"]);

          const baseConfig = fileAt(preview)(
            "packages/config-typescript/base.json",
          );

          assert.include(baseConfig, '"globalJson": "error"');
          assert.notInclude(baseConfig, '"warning"');
          assert.strictEqual(
            packageJson.scripts["check"],
            "bun run --if-present lint && bun run type-check && bun run --if-present infra:check",
          );
          assert.strictEqual(
            packageJson.scripts["type-check"],
            'bun run --filter "*" --if-present type-check',
          );
        }),
    );
  });

  const target = (kind: string, name: string, ...modules: Array<string>) => ({
    target: new TargetIdentity({ kind: TargetKind.make(kind), name }),
    modules: modules.map((id) => ModuleId.make(id)),
  });

  layer(TestLayer)("WebSocket Presence Telemetry", (it) => {
    it.effect("adds shared hooks to the client that opts in", () =>
      Effect.gen(function* () {
        const previewer = yield* RecipePreviewer;

        const config = new StackConfig({
          name: "presence-telemetry",
          runtime: { _tag: "bun" },
          telemetry: { metrics: true },
        });

        const foldkit = target(
          "client-foldkit",
          "foldkit",
          "client-foldkit-ws-presence",
        );

        const client = "apps/react/src/lib/web-socket-client.ts";
        const observer = "packages/observability/src/Presence.ts";

        const plain = yield* previewer.preview({
          config,
          recipe: {
            targets: [
              target("client-react", "react", "client-react-ws-presence"),
              foldkit,
            ],
          },
        });

        assert.isUndefined(fileAt(plain)(observer));
        assert.notInclude(fileAt(plain)(client), "presence.websocket.events");

        const enabled = yield* previewer.preview({
          config,
          recipe: {
            targets: [
              target(
                "client-react",
                "react",
                "client-react-ws-presence-telemetry",
              ),
              foldkit,
            ],
          },
        });

        const file = fileAt(enabled);
        assert.include(file(client), "@repo/observability/Presence");
        assert.notInclude(
          file("apps/foldkit/src/services/ws-client.ts"),
          "presenceSocketTelemetry",
        );
        assert.include(
          file("packages/observability/package.json"),
          '"./Presence": "./src/Presence.ts"',
        );
        assert.include(file(observer), "presence.websocket.events");
        assert.notInclude(file(observer), "Effect.logWarning");
      }),
    );
  });

  describe("generated READMEs", () => {
    const readmeConfig = (runtime: StackConfig["runtime"] = { _tag: "bun" }) =>
      new StackConfig({
        name: "readme-example",
        runtime,
        typescript: "7",
        monorepo: "turbo",
        lint: "oxlint",
        format: "oxfmt",
        test: "vitest",
      });

    const config = readmeConfig();

    const readme = (
      preview: {
        readonly files: ReadonlyArray<{ path: string; contents: string }>;
      },
      path = "README.md",
    ) => {
      const file = preview.files.find((file) => file.path === path);
      assert.isDefined(file, `Missing ${path}`);
      assert.notMatch(file.contents, /\{\{.*?\}\}/);

      return file.contents;
    };

    it.effect(
      "links catalog extension workspaces without assuming they provide a README",
      () =>
        Effect.gen(function* () {
          const previews = yield* RecipePreviewer;

          const preview = yield* previews.preview({
            config,
            recipe: { targets: [target("widget", "demo")] },
          });

          const root = readme(preview);
          assert.include(root, "](apps/demo)");
          assert.notInclude(root, "apps/demo/README.md");
          assert.isTrue(
            preview.files.some((file) => file.path === "apps/demo/main.ts"),
          );
        }).pipe(
          Effect.provide(
            RecipePreviewer.layer.pipe(
              Layer.provide(platform),
              Layer.provide(
                officialCatalogLayerWith([
                  {
                    targets: [
                      {
                        kind: TargetKind.make("widget"),
                        title: "Widget",
                        description: "A catalog extension workspace",
                        requiredModules: [],
                        contributions: [
                          {
                            _tag: "file",
                            path: "{{stack:targetPath}}/main.ts",
                            contents: "export const widget = true;\n",
                          },
                        ],
                      },
                    ],
                    modules: [],
                  },
                ]),
              ),
            ),
          ),
        ),
    );

    it.effect(
      "introduces an empty workspace with its initial recipe and docs",
      () =>
        Effect.gen(function* () {
          const previews = yield* RecipePreviewer;

          const preview = yield* previews.preview({
            config,
            recipe: { targets: [] },
          });

          const root = readme(preview);
          const file = fileAt(preview);
          assert.include(root, "(.docs/README.md)");
          const agents = readme(preview, "AGENTS.md");
          assert.include(agents, ".references/effect/LLMS.md");
          assert.include(agents, "(.docs/README.md)");
          assert.include(agents, "(.docs/agents/effect-guidance.md)");
          assert.include(
            readme(preview, ".docs/agents/effect-guidance.md"),
            'git clone --depth 1 --branch "$tag"',
          );
          assert.include(readme(preview, ".gitignore"), "/.references/");
          assert.isUndefined(file(".docs/effect-source.md"));
          assert.include(
            file(".docs/README.md"),
            "(agents/effect-guidance.md)",
          );
          assert.include(file(".docs/README.md"), "bun run check");
          assert.isUndefined(file(".docs/development/telemetry.md"));
          assert.include(root, "bun install");
          assert.include(root, "no application yet");
          assert.notInclude(root, "`bun run dev`");
          assert.include(root, "## Initial scaffold recipe");
          assert.include(root, "stack-effect@latest create readme-example");
          assert.include(root, "https://stack-effect.lloydrichards.dev");
          assert.notInclude(root, "--target server/");
        }).pipe(Effect.provide(TestLayer)),
    );

    for (const [runtime, command, script] of [
      [{ _tag: "node", packageManager: "pnpm" }, "pnpm run", "vitest run"],
      [{ _tag: "deno" }, "deno task", "vitest run --pool=threads"],
    ] as const) {
      it.effect(
        `documents the ${runtime._tag} package test script when Vitest is selected`,
        () =>
          Effect.gen(function* () {
            const previews = yield* RecipePreviewer;

            const preview = yield* previews.preview({
              config: new StackConfig({
                name: config.name,
                runtime,
                test: "vitest",
              }),
              recipe: { targets: [] },
            });

            const agents = readme(preview, "AGENTS.md");
            const testing = readme(preview, ".docs/agents/testing.md");

            assert.match(agents, /^# Project instructions$/mu);
            assert.include(agents, `\`${command} check\``);
            assert.include(agents, "(.docs/README.md)");
            assert.notInclude(agents, "<!--");
            assert.include(testing, `"test": "${script}"`);
            assert.include(testing, `\`${command} test\``);
            assert.include(
              readme(preview, ".docs/README.md"),
              "[Testing](agents/testing.md)",
            );
          }).pipe(Effect.provide(TestLayer)),
      );
    }

    for (const [signal, exporter] of [
      ["traces", "OTEL_TRACES_EXPORTER"],
      ["metrics", "OTEL_METRICS_EXPORTER"],
      ["logs", "OTEL_LOGS_EXPORTER"],
    ] as const) {
      it.effect(`documents ${signal} without adding Local Grafana`, () =>
        Effect.gen(function* () {
          const previewer = yield* RecipePreviewer;

          const preview = yield* previewer.preview({
            config: new StackConfig({
              name: config.name,
              runtime: config.runtime,
              telemetry: { [signal]: true },
            }),
            recipe: { targets: [] },
          });

          const guide = readme(preview, ".docs/development/telemetry.md");
          const index = readme(preview, ".docs/README.md");

          assert.include(guide, "## Export and verify telemetry");
          assert.notInclude(guide, "<!-- stack-effect:");
          assert.deepEqual(
            guide.match(/OTEL_(?:TRACES|METRICS|LOGS)_EXPORTER/gu),
            [exporter],
          );
          assert.include(index, "[Telemetry](development/telemetry.md)");
          assert.notInclude(index, "<!-- stack-effect:");
          assert.isUndefined(
            fileAt(preview)("tools/telemetry/compose.telemetry.yaml"),
          );
        }).pipe(Effect.provide(TestLayer)),
      );
    }

    for (const [selection, heading, setting] of [
      [
        target("cloudflare-worker", "edge", "alchemy-worker-tracing"),
        "## Find a deployed Worker trace",
        "Cloudflare Workers Observability",
      ],
      [
        target("client-react", "web", "client-react-devtools"),
        "## Trace a React app with Effect DevTools",
        "VITE_ENABLE_DEVTOOLS=true",
      ],
    ] as const) {
      it.effect(
        `includes only the ${selection.target.kind} telemetry instructions`,
        () =>
          Effect.gen(function* () {
            const previewer = yield* RecipePreviewer;

            const preview = yield* previewer.preview({
              config,
              recipe: { targets: [selection] },
            });

            const guide =
              fileAt(preview)(".docs/development/telemetry.md") ?? "";

            assert.deepEqual(guide.match(/^## .+$/gmu), [heading]);
            assert.include(guide, setting);
          }).pipe(Effect.provide(TestLayer)),
      );
    }

    it.effect(
      "links implied full-stack targets and explains their selected database",
      () =>
        Effect.gen(function* () {
          const previews = yield* RecipePreviewer;

          const preview = yield* previews.preview({
            config,
            recipe: {
              targets: [
                target("client-react", "web", "client-react-http-api-todos"),
                target("server", "api", "server-http-api-todos"),
                target("package-db", "db", "package-db-sqlite"),
              ],
            },
          });

          const root = readme(preview);

          for (const path of [
            "apps/web",
            "apps/api",
            "packages/domain",
            "packages/db",
          ]) {
            assert.include(root, `](${path})`);
            readme(preview, `${path}/README.md`);
          }

          assert.include(root, "--target server/api:");
          assert.include(root, "--target package-db/db:");
          assert.include(
            readme(preview, "apps/web/README.md"),
            "VITE_SERVER_URL",
          );
          assert.include(
            readme(preview, "apps/api/README.md"),
            "ALLOWED_ORIGINS",
          );
          const database = readme(preview, "packages/db/README.md");
          assert.include(database, "bun run db:migrate");
          assert.include(database, "data/app.sqlite");
          assert.notInclude(database, "## Postgres setup");
        }).pipe(Effect.provide(TestLayer)),
    );

    it.effect(
      "uses one named database for the Todo HTTP API and RPC handlers",
      () =>
        Effect.gen(function* () {
          const previews = yield* RecipePreviewer;

          const server = target(
            "server",
            "api",
            "server-http-api-todos",
            "server-http-rpc-todos",
          );

          for (const provider of ["package-db-sqlite", "package-db-postgres"]) {
            const database = target("package-db", "team/tasks", provider);

            const preview = yield* previews.preview({
              config,
              recipe: {
                targets: [server, database],
                bindings: [
                  {
                    owner: server.target,
                    moduleId: ModuleId.make("server-todo-persistence"),
                    role: DependencyRole.make("database"),
                    target: database.target,
                  },
                ],
              },
            });

            const contents = (path: string) =>
              preview.files.find((file) => file.path === path)?.contents ?? "";

            const postgres = provider === "package-db-postgres";

            for (const path of [
              "apps/api/.env.example",
              "packages/team/tasks/.env.example",
            ]) {
              assert.include(
                contents(path),
                postgres ? "DATABASE_URL=" : "DATABASE_FILE=",
              );
              assert.notInclude(
                contents(path),
                postgres ? "DATABASE_FILE=" : "DATABASE_URL=",
              );
            }

            assert.include(
              contents("apps/api/src/services/TodoRepository.ts"),
              '"@repo/team-tasks/Migrations"',
            );
            assert.include(
              contents("apps/api/src/services/TodoRepository.ts"),
              '"@repo/team-tasks/TodoRepository"',
            );
            assert.include(
              contents("apps/api/package.json"),
              '"@repo/team-tasks": "workspace:*"',
            );
            assert.include(
              readme(preview, "apps/api/README.md"),
              "@repo/team-tasks",
            );
            assert.isTrue(
              preview.files.some(
                ({ path }) =>
                  path ===
                  "packages/team/tasks/src/migrations/0002_create_todos.ts",
              ),
            );
            assert.isFalse(
              preview.files.some(({ path }) => path.startsWith("packages/db/")),
            );
          }
        }).pipe(Effect.provide(TestLayer)),
    );

    it.effect(
      "keeps publishing guidance and root links for a nested library",
      () =>
        Effect.gen(function* () {
          const previews = yield* RecipePreviewer;

          const preview = yield* previews.preview({
            config: readmeConfig({ _tag: "node", packageManager: "pnpm" }),
            recipe: {
              targets: [target("package", "sdk/client", "package-library")],
            },
          });

          const library = readme(preview, "packages/sdk/client/README.md");
          assert.include(library, "# @repo/sdk-client");
          assert.include(library, "../../../README.md#get-started");
          assert.include(library, 'from "@repo/sdk-client"');
          assert.include(library, "npm run pack");
          assert.include(library, "compiled entry point");
          assert.include(readme(preview), "pnpm install");
        }).pipe(Effect.provide(TestLayer)),
    );

    it.effect(
      "generates Deno tasks and Compose setup for a named Postgres package",
      () =>
        Effect.gen(function* () {
          const previews = yield* RecipePreviewer;

          const preview = yield* previews.preview({
            config: new StackConfig({
              name: config.name,
              runtime: { _tag: "deno" },
            }),
            recipe: {
              targets: [
                target("package-db", "team/reporting", "package-db-postgres"),
              ],
            },
          });

          const database = readme(preview, "packages/team/reporting/README.md");
          assert.include(database, "deno task db:migrate");
          assert.include(
            database,
            "docker compose --env-file packages/team/reporting/.env -f packages/team/reporting/docker-compose.yml",
          );
          assert.isTrue(
            preview.files.some(
              ({ path }) => path === "packages/team/reporting/src/Database.ts",
            ),
          );
          assert.notInclude(database, "## SQLite storage");
          const guides = readme(preview, ".docs/README.md");
          assert.include(guides, "deno task type-check:all");
          assert.notInclude(guides, "deno run lint");
          assert.match(guides, /\]\((?:\.\/)?development\/database\.md\)/u);
          assert.notInclude(guides, "telemetry.md");
          const guide = readme(preview, ".docs/development/database.md");
          assert.include(guide, "deno task db:migrate");
          assert.include(guide, "docker compose");
          assert.notMatch(guide, /^## .*(?:SQLite|D1)/imu);
        }).pipe(Effect.provide(TestLayer)),
    );

    it.effect(
      "keeps a compatible Effect range when adding an unrelated module",
      () =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const recipes = yield* RecipeResolver;
          const blueprints = yield* BlueprintResolver;
          const plans = yield* Planner;
          const applies = yield* Applier;

          const resolve = (modules: ReadonlyArray<string>) =>
            recipes
              .resolve(
                { targets: modules.map((id) => target("server", "api", id)) },
                { config, providerStrategy: { _tag: "fail-on-ambiguous" } },
              )
              .pipe(
                Effect.flatMap((selection) =>
                  blueprints.resolve(selection, config),
                ),
                Effect.flatMap((blueprint) =>
                  plans.build({ blueprint, config, repositoryRoot: "/repo" }),
                ),
              );

          yield* fs.makeDirectory("/repo", { recursive: true });
          yield* applies.apply({
            apply: new Apply({
              plan: yield* resolve(["server-http-api"]),
              decisions: [],
            }),
            repositoryRoot: "/repo",
          });
          const manifestPath = "/repo/apps/api/package.json";
          const manifest = yield* fs.readFileString(manifestPath);
          yield* fs.writeFileString(
            manifestPath,
            manifest.replace(/"effect": "[^"]+"/, '"effect": "^4.1.4"'),
          );

          const plan = yield* resolve(["server-http-api", "server-devtools"]);

          assert.deepStrictEqual(
            plan.conflicts
              .filter((conflict) => conflict.path === "apps/api/package.json")
              .map((conflict) => conflict.path),
            [],
          );
        }).pipe(Effect.provide(applyLayer)),
    );

    it.effect(
      "requires an Effect upgrade and preserves customized Workshop Checklist instructions",
      () =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const recipes = yield* RecipeResolver;
          const blueprints = yield* BlueprintResolver;
          const plans = yield* Planner;
          const applies = yield* Applier;
          const skillPath = "apps/remote/src/skills/WorkshopChecklistSkill.ts";

          const customSkill =
            "// Custom packing instructions: bring spare labels.\n";

          yield* fs.makeDirectory("/repo/apps/remote/src/skills", {
            recursive: true,
          });
          yield* fs.writeFileString(`/repo/${skillPath}`, customSkill);
          const manifestPath = "apps/remote/package.json";
          yield* fs.writeFileString(
            `/repo/${manifestPath}`,
            '{"name":"server-mcp-remote","dependencies":{"effect":"4.1.4"}}',
          );

          const selection = yield* recipes.resolve(
            {
              targets: [
                target("server-mcp", "remote", "mcp-skill-workshop-checklist"),
              ],
            },
            { config, providerStrategy: { _tag: "fail-on-ambiguous" } },
          );

          const blueprint = yield* blueprints.resolve(selection, config);

          const plan = yield* plans.build({
            blueprint,
            config,
            repositoryRoot: "/repo",
          });

          assert.isTrue(
            plan.conflicts.some(
              (conflict) =>
                Predicate.isTagged(conflict, "dependencies") &&
                conflict.path === manifestPath &&
                conflict.section === "dependencies" &&
                conflict.name === "effect" &&
                conflict.currentVersion === "4.1.4" &&
                conflict.requiredVersion === EFFECT_VERSION,
            ),
          );

          yield* fs.writeFileString(
            `/repo/${manifestPath}`,
            `{"name":"server-mcp-remote","dependencies":{"effect":"${EFFECT_VERSION}"}}`,
          );

          const upgradedPlan = yield* plans.build({
            blueprint,
            config,
            repositoryRoot: "/repo",
          });

          assert.isTrue(
            upgradedPlan.conflicts.some(
              (conflict) => conflict.path === skillPath,
            ),
          );

          const decisions = [
            ...new Set(upgradedPlan.conflicts.map((conflict) => conflict.path)),
          ].map((path) => ({ path, value: "skip" as const }));

          yield* applies.apply({
            apply: new Apply({ plan: upgradedPlan, decisions }),
            repositoryRoot: "/repo",
          });
          assert.strictEqual(
            yield* fs.readFileString(`/repo/${skillPath}`),
            customSkill,
          );
        }).pipe(Effect.provide(applyLayer)),
    );

    it.effect(
      "preserves edited root and local READMEs when adding a module",
      () =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const recipes = yield* RecipeResolver;
          const blueprints = yield* BlueprintResolver;
          const plans = yield* Planner;
          const applies = yield* Applier;

          const initial = yield* recipes.resolve(
            { targets: [target("server", "api", "server-http-api")] },
            { config, providerStrategy: { _tag: "fail-on-ambiguous" } },
          );

          const initialBlueprint = yield* blueprints.resolve(initial, config);
          yield* fs.makeDirectory("/repo", { recursive: true });

          const first = yield* plans.build({
            blueprint: initialBlueprint,
            config,
            repositoryRoot: "/repo",
          });

          yield* applies.apply({
            apply: new Apply({ plan: first, decisions: [] }),
            repositoryRoot: "/repo",
          });
          const originalRoot = yield* fs.readFileString("/repo/README.md");

          const edits = [
            ["README.md", `${originalRoot}\nCustom onboarding instructions.\n`],
            ["apps/api/README.md", "# Our API\n\nCustom operations guide.\n"],
            [
              "packages/domain/README.md",
              "# Our contracts\n\nCustom contract guide.\n",
            ],
          ] as const;

          yield* Effect.forEach(edits, ([path, contents]) =>
            fs.writeFileString(`/repo/${path}`, contents),
          );

          const selection = yield* recipes.resolve(
            {
              targets: [
                target("server", "api", "server-http-api-todos"),
                target("package-db", "db", "package-db-sqlite"),
              ],
            },
            { config, providerStrategy: { _tag: "fail-on-ambiguous" } },
          );

          const blueprint = yield* blueprints.resolve(selection, config);

          const plan = yield* plans.build({
            blueprint,
            config,
            repositoryRoot: "/repo",
          });

          for (const [path] of edits) {
            assert.isTrue(
              plan.conflicts.some((conflict) => conflict.path === path),
              `${path} must require explicit replacement`,
            );
          }

          const decisions = [
            ...new Set(plan.conflicts.map((conflict) => conflict.path)),
          ].map((path) => ({ path, value: "skip" as const }));

          yield* applies.apply({
            apply: new Apply({ plan, decisions }),
            repositoryRoot: "/repo",
          });

          for (const [path, contents] of edits) {
            assert.strictEqual(
              yield* fs.readFileString(`/repo/${path}`),
              contents,
            );
          }

          assert.isTrue(yield* fs.exists("/repo/packages/db/README.md"));
          assert.isTrue(yield* fs.exists("/repo/apps/api/src/api/Todo.ts"));
        }).pipe(Effect.provide(applyLayer)),
    );
  });

  describe("HTTP API documentation", () => {
    const config = new StackConfig({
      name: Schema.NonEmptyString.make("documented"),
      runtime: { _tag: "bun" },
    });

    const documentedApiPath = "apps/api/src/api/DocumentedApi.ts";

    // The Todo repository needs one database provider.
    const todoTargets = [
      target("server", "api", "server-http-api-todos"),
      target("package-db", "db", "package-db-sqlite"),
    ];

    const previewServer = Effect.fnUntraced(function* (
      modules: ReadonlyArray<string>,
      others: ReadonlyArray<ReturnType<typeof target>> = [],
    ) {
      const previews = yield* RecipePreviewer;

      const preview = yield* previews.preview({
        config,
        recipe: { targets: [target("server", "api", ...modules), ...others] },
      });

      return (path: string) =>
        preview.files.find((file) => file.path === path)?.contents;
    }, Effect.provide(TestLayer));

    // Each add selects only its own modules, as `stack-effect add` does, and
    // skips the conflicts on generated READMEs.
    const addInOrder = Effect.fnUntraced(function* (
      adds: ReadonlyArray<ReadonlyArray<ReturnType<typeof target>>>,
    ) {
      const fs = yield* FileSystem.FileSystem;
      const recipes = yield* RecipeResolver;
      const blueprints = yield* BlueprintResolver;
      const plans = yield* Planner;
      const applies = yield* Applier;
      yield* fs.makeDirectory("/repo", { recursive: true });

      const conflictPaths = yield* Effect.forEach(adds, (targets) =>
        Effect.gen(function* () {
          const selection = yield* recipes.resolve(
            { targets },
            { config, providerStrategy: { _tag: "fail-on-ambiguous" } },
          );

          const plan = yield* plans.build({
            blueprint: yield* blueprints.resolve(selection, config),
            config,
            repositoryRoot: "/repo",
          });

          const paths = [
            ...new Set(plan.conflicts.map((conflict) => conflict.path)),
          ];

          yield* applies.apply({
            apply: new Apply({
              plan,
              decisions: paths.map((path) => ({
                path,
                value: "skip" as const,
              })),
            }),
            repositoryRoot: "/repo",
          });

          return paths;
        }),
      );

      return {
        conflictPaths: conflictPaths.flat(),
        documented: yield* fs.readFileString(`/repo/${documentedApiPath}`),
      };
    }, Effect.provide(applyLayer));

    it.effect(
      "serves the OpenAPI document for the base Api without the docs page",
      () =>
        Effect.gen(function* () {
          const fileAt = yield* previewServer([
            "server-http-api",
            "server-http-api-openapi",
          ]);

          const documented = fileAt(documentedApiPath);
          assert.include(
            documented,
            "export const DocumentedApi = ServerApi.add(HealthGroup, HelloGroup);",
          );
          assert.notInclude(documented, "TodoGroup");
          // A "/" prefix would give the health endpoint an empty OpenAPI path.
          assert.notInclude(
            fileAt("packages/domain/src/Api.ts"),
            '.prefix("/")',
          );
          assert.include(
            fileAt("apps/api/src/api/OpenApi.ts"),
            '"/openapi.json"',
          );
          assert.include(fileAt("apps/api/src/index.ts"), "OpenApiRoutes");
          assert.isUndefined(fileAt("apps/api/src/api/Docs.ts"));
        }),
    );

    it.effect(
      "documents the Todo API too when the Todo HTTP API is selected",
      () =>
        Effect.gen(function* () {
          const fileAt = yield* previewServer(
            [
              "server-http-api",
              "server-http-api-todos",
              "server-http-api-openapi",
              "server-http-api-docs",
            ],
            todoTargets.slice(1),
          );

          const documented = fileAt(documentedApiPath);
          assert.include(
            documented,
            'import { TodoGroup } from "@repo/domain/TodoApi";',
          );
          assert.include(
            documented,
            "export const DocumentedApi = ServerApi.add(HealthGroup, HelloGroup, TodoGroup);",
          );
          assert.include(
            fileAt("apps/api/src/api/Docs.ts"),
            'HttpApiScalar.layer(DocumentedApi, {\n  path: "/docs",\n  scalar: { withDefaultFonts: false },',
          );
          const index = fileAt("apps/api/src/index.ts") ?? "";
          assert.include(index, "OpenApiRoutes");
          assert.include(index, "ApiDocsRoutes");
        }),
    );

    it.effect("serves the docs page without the OpenAPI document route", () =>
      Effect.gen(function* () {
        const fileAt = yield* previewServer([
          "server-http-api",
          "server-http-api-docs",
        ]);

        assert.isDefined(fileAt(documentedApiPath));
        assert.include(fileAt("apps/api/src/index.ts"), "ApiDocsRoutes");
        assert.isUndefined(fileAt("apps/api/src/api/OpenApi.ts"));
      }),
    );

    for (const { order, adds } of [
      {
        order: "Todo, then the OpenAPI document",
        adds: [
          todoTargets,
          [target("server", "api", "server-http-api-openapi")],
        ],
      },
      {
        order: "the docs page, then Todo",
        adds: [[target("server", "api", "server-http-api-docs")], todoTargets],
      },
    ]) {
      it.effect(`documents Todo when adding ${order}`, () =>
        Effect.gen(function* () {
          const { conflictPaths, documented } = yield* addInOrder(adds);
          assert.deepStrictEqual(
            conflictPaths.filter((path) => !path.endsWith("README.md")),
            [],
          );
          assert.include(
            documented,
            'import { TodoGroup } from "@repo/domain/TodoApi";',
          );
          assert.include(
            documented,
            "ServerApi.add(HealthGroup, HelloGroup, TodoGroup)",
          );
        }),
      );
    }
  });

  describe("Alchemy deployment", () => {
    const preview = Effect.fnUntraced(function* (
      kind: string,
      modules: ReadonlyArray<string>,
    ) {
      const service = yield* RecipePreviewer;

      return yield* service.preview({
        config: new StackConfig({
          name: Schema.NonEmptyString.make("deployment"),
          runtime: { _tag: "bun" },
        }),
        recipe: {
          targets: [
            {
              target: new TargetIdentity({
                kind: TargetKind.make(kind),
                name: kind === "workspace" ? "root" : "app",
              }),
              modules: modules.map((id) => ModuleId.make(id)),
            },
          ],
        },
      });
    }, Effect.provide(TestLayer));

    it.effect("ordinary applications do not acquire infrastructure", () =>
      Effect.gen(function* () {
        const result = yield* preview("client-foldkit", []);
        assert.isFalse(
          result.files.some((file) => file.path === "alchemy.run.ts"),
        );
        assert.isUndefined(fileAt(result)(".docs/development/deploying.md"));
        assert.notInclude(
          result.files.find((file) => file.path === "package.json")?.contents ??
            "",
          '"alchemy"',
        );
      }),
    );

    for (const kind of ["client-foldkit", "client-react"]) {
      it.effect(`${kind} deployment adds no backend or HTTP feature`, () =>
        Effect.gen(function* () {
          const result = yield* preview(kind, [`alchemy-${kind}-website`]);
          assert.isTrue(
            result.files.some((file) => file.path === "apps/app/alchemy.ts"),
          );
          assert.isFalse(
            result.files.some(
              (file) =>
                file.path.startsWith("apps/") &&
                !file.path.startsWith("apps/app/"),
            ),
          );

          const root =
            result.files.find((file) => file.path === "alchemy.run.ts")
              ?.contents ?? "";

          assert.include(root, "const Applications = Effect.all({})");
          assert.notInclude(root, "./apps/");
          const guide = fileAt(result)(".docs/development/deploying.md") ?? "";
          assert.include(guide, "## Register a website");
          assert.include(guide, "bun run infra:plan");
          assert.notInclude(guide, "## Register a Worker");
          assert.notInclude(guide, "## Check the CAFE website and API");
        }),
      );
    }

    it.effect(
      "Worker deployment scaffolds the shared API independently of a frontend",
      () =>
        Effect.gen(function* () {
          const result = yield* preview("cloudflare-worker", [
            "alchemy-worker-deployment",
          ]);

          assert.isFalse(
            result.files.some(
              (file) =>
                file.path.startsWith("apps/") &&
                !file.path.startsWith("apps/app/"),
            ),
          );
          assert.notInclude(
            result.files.find(
              (file) =>
                file.path.endsWith("/src/Api.ts") &&
                file.path.startsWith("apps/"),
            )?.contents ?? "",
            "alchemy/",
          );
          assert.include(
            result.files.find((file) => file.path === "apps/app/alchemy.ts")
              ?.contents ?? "",
            "HttpRouter.toHttpEffect",
          );
          const guide = fileAt(result)(".docs/development/deploying.md") ?? "";
          assert.include(guide, "## Register a Worker");
          assert.notInclude(guide, "## Register a website");
          assert.include(
            fileAt(result)("apps/app/README.md") ?? "",
            "../../.docs/development/deploying.md)",
          );
        }),
    );

    for (const { modules, bindings } of [
      { modules: [], bindings: "Layer.mergeAll(Layer.empty)" },
      {
        modules: ["alchemy-worker-tracing"],
        bindings: "Layer.mergeAll(Cloudflare.Telemetry())",
      },
    ]) {
      it.effect(`Worker deployment provides ${bindings} to the Worker`, () =>
        Effect.gen(function* () {
          const result = yield* preview("cloudflare-worker", [
            "alchemy-worker-deployment",
            ...modules,
          ]);

          const worker =
            result.files.find((file) => file.path === "apps/app/alchemy.ts")
              ?.contents ?? "";

          assert.include(worker, `const WorkerBindings = ${bindings};`);
          assert.include(worker, "Effect.provide(WorkerBindings)");
        }),
      );
    }

    it.effect(
      "D1 Database adds a migrated database route through the Worker anchors",
      () =>
        Effect.gen(function* () {
          const plain = yield* preview("cloudflare-worker", [
            "alchemy-worker-deployment",
          ]);

          const result = yield* preview("cloudflare-worker", [
            "alchemy-worker-deployment",
            "alchemy-worker-d1",
            "alchemy-worker-tracing",
          ]);

          const fileOf = (
            files: ReadonlyArray<{ path: string; contents: string }>,
            path: string,
          ) => files.find((file) => file.path === path)?.contents ?? "";

          assert.include(
            fileOf(plain.files, "apps/app/alchemy.ts"),
            "const WorkerRoutes = Layer.mergeAll(ApiRoutes);",
          );
          const worker = fileOf(result.files, "apps/app/alchemy.ts");
          assert.include(
            worker,
            'import { DatabaseRoutes } from "./src/Database";',
          );
          assert.include(worker, "Cloudflare.D1.QueryDatabaseBinding");
          assert.include(worker, "Cloudflare.Telemetry()");
          assert.include(worker, "Layer.mergeAll(ApiRoutes, DatabaseRoutes)");
          const database = fileOf(result.files, "apps/app/src/Database.ts");
          assert.include(database, 'const targetPath = "apps/app"');
          assert.include(database, "migrations: `${targetPath}/migrations`");
          const guide = fileOf(result.files, ".docs/development/database.md");
          assert.include(guide, "/db/health");
          assert.notMatch(guide, /^## .*(?:SQLite|Postgres)/imu);
          assert.include(
            fileOf(
              result.files,
              "apps/app/migrations/0001_create_db_health.sql",
            ),
            "CREATE TABLE IF NOT EXISTS db_health",
          );
          assert.include(
            fileOf(result.files, "apps/app/package.json"),
            '"@alchemy.run/cloudflare": "2.0.0-beta.87"',
          );
        }),
    );

    it.effect("D1 Database gives each Worker its own database", () =>
      Effect.gen(function* () {
        const previews = yield* RecipePreviewer;

        const result = yield* previews.preview({
          config: new StackConfig({
            name: Schema.NonEmptyString.make("deployment"),
            runtime: { _tag: "bun" },
          }),
          recipe: {
            targets: ["api", "jobs"].map((name) =>
              target(
                "cloudflare-worker",
                name,
                "alchemy-worker-deployment",
                "alchemy-worker-d1",
              ),
            ),
          },
        });

        const databaseIds = ["api", "jobs"].map(
          (name) =>
            fileAt(result)(`apps/${name}/src/Database.ts`)?.match(
              /Cloudflare\.D1\.Database\(\s*"([^"]+)"/,
            )?.[1],
        );

        assert.deepStrictEqual(databaseIds, [
          "cloudflare-worker-api-database",
          "cloudflare-worker-jobs-database",
        ]);
      }).pipe(Effect.provide(TestLayer)),
    );

    const deployedWorker = Effect.gen(function* () {
      const recipes = yield* RecipeResolver;
      const blueprints = yield* BlueprintResolver;
      const plans = yield* Planner;
      const applies = yield* Applier;

      const config = new StackConfig({
        name: Schema.NonEmptyString.make("deployment"),
        runtime: { _tag: "bun" },
      });

      const plan = (modules: ReadonlyArray<string>) =>
        recipes
          .resolve(
            { targets: [target("cloudflare-worker", "api", ...modules)] },
            { config, providerStrategy: { _tag: "fail-on-ambiguous" } },
          )
          .pipe(
            Effect.flatMap((selection) =>
              blueprints.resolve(selection, config),
            ),
            Effect.flatMap((blueprint) =>
              plans.build({ blueprint, config, repositoryRoot: "/repo" }),
            ),
          );

      const applySkippingConflicts = (
        planned: Effect.Success<ReturnType<typeof plan>>,
      ) =>
        applies.apply({
          apply: new Apply({
            plan: planned,
            decisions: [
              ...new Set(planned.conflicts.map(({ path }) => path)),
            ].map((path) => ({ path, value: "skip" as const })),
          }),
          repositoryRoot: "/repo",
        });

      yield* (yield* FileSystem.FileSystem).makeDirectory("/repo", {
        recursive: true,
      });

      return { plan, applySkippingConflicts };
    });

    it.effect(
      "Worker Tracing composes into an already deployed Worker without a conflict",
      () =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const { plan, applySkippingConflicts } = yield* deployedWorker;
          yield* applySkippingConflicts(
            yield* plan(["alchemy-worker-deployment"]),
          );

          const traced = yield* plan([
            "alchemy-worker-deployment",
            "alchemy-worker-tracing",
          ]);

          const workerPath = "apps/api/alchemy.ts";
          assert.deepStrictEqual(
            traced.conflicts.filter(({ path }) => path === workerPath),
            [],
          );
          yield* applySkippingConflicts(traced);
          assert.include(
            yield* fs.readFileString(`/repo/${workerPath}`),
            "const WorkerBindings = Layer.mergeAll(Cloudflare.Telemetry());",
          );
        }).pipe(Effect.provide(applyLayer)),
    );

    it.effect("D1 Database files keep the user's edits behind a conflict", () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const { plan, applySkippingConflicts } = yield* deployedWorker;

        const databasePaths = [
          "apps/api/src/Database.ts",
          "apps/api/migrations/0001_create_db_health.sql",
        ];

        const edited = "-- edited by the user\n";
        yield* applySkippingConflicts(
          yield* plan(["alchemy-worker-deployment", "alchemy-worker-d1"]),
        );
        yield* Effect.forEach(
          databasePaths,
          (path) => fs.writeFileString(`/repo/${path}`, edited),
          { discard: true },
        );

        const replanned = yield* plan([
          "alchemy-worker-deployment",
          "alchemy-worker-d1",
          "alchemy-worker-tracing",
        ]);

        assert.sameDeepMembers(
          replanned.conflicts
            .filter(({ path }) => databasePaths.includes(path))
            .map(({ _tag, path }) => ({ _tag, path })),
          databasePaths.map((path) => ({ _tag: "completeFile", path })),
        );
        yield* applySkippingConflicts(replanned);

        for (const path of databasePaths) {
          assert.strictEqual(yield* fs.readFileString(`/repo/${path}`), edited);
        }
      }).pipe(Effect.provide(applyLayer)),
    );

    it.effect(
      "the Worker HTTP client adds the shared contract without creating a backend or deployment",
      () =>
        Effect.gen(function* () {
          const result = yield* preview("client-foldkit", [
            "client-foldkit-http-api-worker",
          ]);

          assert.isFalse(
            result.files.some(
              (file) =>
                file.path.startsWith("apps/") &&
                !file.path.startsWith("apps/app/"),
            ),
          );
          assert.isTrue(
            result.files.some(
              (file) => file.path === "packages/domain/src/Api.ts",
            ),
          );
          assert.isFalse(
            result.files.some((file) => file.path === "alchemy.run.ts"),
          );
          assert.isTrue(
            result.files.some((file) =>
              file.path.endsWith("/src/features/rest.ts"),
            ),
          );
        }),
    );

    it.effect(
      "CAFE adds optional Foldkit modules and imports the deployment packages by name",
      () =>
        Effect.gen(function* () {
          const previews = yield* RecipePreviewer;

          const result = yield* previews.preview({
            config: new StackConfig({
              name: "deployment",
              runtime: { _tag: "bun" },
            }),
            recipe: {
              targets: [
                target("workspace", "root", "workspace-alchemy-cafe"),
                target("client-foldkit", "web", "client-foldkit-devtools"),
              ],
            },
          });

          const stack =
            result.files.find(({ path }) => path === "alchemy.run.ts")
              ?.contents ?? "";

          const paths = result.files.map(({ path }) => path);
          assert.includeMembers(paths, [
            "apps/web/alchemy.ts",
            "apps/web/src/devtools.ts",
            "apps/web/src/features/rest.ts",
            "apps/api/alchemy.ts",
            "apps/api/src/Api.ts",
            "packages/domain/src/Api.ts",
            "packages/config-typescript/vite.json",
          ]);
          assert.include(result.command, "--target client-foldkit/web:");
          assert.include(stack, '"client-foldkit-web/alchemy"');
          assert.include(stack, '"cloudflare-worker-api/alchemy"');
          assert.include(
            stack,
            "Website({ VITE_HTTP_API_URL: api.url.as<string>() })",
          );
          assert.include(stack, "return { api: api.url, web: web.url }");
          const guide = fileAt(result)(".docs/development/deploying.md") ?? "";
          assert.include(guide, "## Check the CAFE website and API");
          assert.include(guide, "## Register a website");
          assert.include(guide, "## Register a Worker");
        }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("CAFE composes with server-backed Presence and AI Chat", () =>
      Effect.gen(function* () {
        const previews = yield* RecipePreviewer;

        const result = yield* previews.preview({
          config: new StackConfig({
            name: "deployment",
            runtime: { _tag: "bun" },
          }),
          recipe: {
            targets: [
              target("workspace", "root", "workspace-alchemy-cafe"),
              target(
                "client-foldkit",
                "web",
                "client-foldkit-ws-presence",
                "client-foldkit-chat",
              ),
              target("server", "", "server-ws-presence", "server-chat-rpc"),
            ],
          },
        });

        const contents = (file: string) =>
          result.files.find(({ path }) => path === file)?.contents ?? "";

        assert.include(contents("apps/api/src/Api.ts"), "HttpApi");
        assert.include(contents("apps/server-api/src/index.ts"), "Presence");
        assert.include(contents("apps/server-api/src/index.ts"), "Chat");
        assert.include(
          contents("apps/web/src/features/rest.ts"),
          "VITE_HTTP_API_URL",
        );
        assert.include(
          contents("apps/web/src/services/rpc-client.ts"),
          "VITE_RPC_URL",
        );
        assert.include(
          contents("apps/web/src/services/ws-client.ts"),
          "VITE_WS_URL",
        );
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("CAFE follows renamed Worker and Foldkit targets", () =>
      Effect.gen(function* () {
        const previews = yield* RecipePreviewer;

        const result = yield* previews.preview({
          config: new StackConfig({
            name: "deployment",
            runtime: { _tag: "bun" },
          }),
          recipe: {
            bindings: [
              {
                owner: target("workspace", "root").target,
                moduleId: ModuleId.make("workspace-alchemy-cafe"),
                role: "api",
                target: target("cloudflare-worker", "services/backend").target,
              },
              {
                owner: target("workspace", "root").target,
                moduleId: ModuleId.make("workspace-alchemy-cafe"),
                role: "website",
                target: target("client-foldkit", "site").target,
              },
            ],
            targets: [
              target("workspace", "root", "workspace-alchemy-cafe"),
              target("cloudflare-worker", "other", "alchemy-worker-deployment"),
            ],
          },
        });

        const paths = result.files.map(({ path }) => path);
        assert.includeMembers(paths, [
          "apps/services/backend/alchemy.ts",
          "apps/site/alchemy.ts",
        ]);
        assert.notInclude(paths, "apps/api/alchemy.ts");
        assert.notInclude(paths, "apps/web/alchemy.ts");
        const stack = fileAt(result)("alchemy.run.ts") ?? "";
        assert.include(stack, '"cloudflare-worker-services-backend/alchemy"');
        assert.include(stack, '"client-foldkit-site/alchemy"');
        const manifest = decodePackageJson(fileAt(result)("package.json"));
        assert.propertyVal(
          manifest.devDependencies,
          "cloudflare-worker-services-backend",
          "workspace:*",
        );
        assert.propertyVal(
          manifest.devDependencies,
          "client-foldkit-site",
          "workspace:*",
        );
        assert.include(result.command, "--bind-target");
        assert.include(result.command, '"role":"api"');
        assert.include(result.command, '"name":"services/backend"');
        assert.include(result.command, '"role":"website"');
        assert.include(result.command, '"name":"site"');
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect(
      "rejects a binding that disagrees with an explicitly selected path",
      () =>
        Effect.gen(function* () {
          const previews = yield* RecipePreviewer;

          const error = yield* previews
            .preview({
              config: new StackConfig({
                name: "deployment",
                runtime: { _tag: "bun" },
              }),
              recipe: {
                targets: [
                  target("workspace", "root", "workspace-alchemy-cafe"),
                  target("cloudflare-worker", "api"),
                ],
                bindings: [
                  {
                    owner: target("workspace", "root").target,
                    moduleId: ModuleId.make("workspace-alchemy-cafe"),
                    role: "api",
                    target: target("cloudflare-worker", "").target,
                  },
                ],
              },
            })
            .pipe(Effect.flip);

          assert.include(error.message, "requests apps/cloudflare-worker-api");
          assert.include(error.message, "already uses apps/api");
        }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("renders a quoted SQLite package path as a source string", () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const blueprints = yield* BlueprintResolver;
        const plans = yield* Planner;
        const applies = yield* Applier;
        const repositoryRoot = "/repo";
        const directory = 'packages/quoted "storage"/db';

        const config = new StackConfig({
          name: "storage",
          runtime: { _tag: "bun" },
        });

        yield* fs.makeDirectory(`${repositoryRoot}/${directory}`, {
          recursive: true,
        });
        yield* fs.writeFileString(
          `${repositoryRoot}/${directory}/package.json`,
          '{"name":"@repo/db"}',
        );

        const blueprint = yield* blueprints.resolve(
          {
            targets: [
              {
                identity: new TargetIdentity({
                  kind: TargetKind.make("package-db"),
                  name: "db",
                }),
                modules: [{ id: ModuleId.make("package-db-sqlite") }],
              },
            ],
          },
          config,
        );

        const plan = yield* plans.build({ blueprint, config, repositoryRoot });

        const result = yield* applies.apply({
          apply: new Apply({ plan, decisions: [] }),
          repositoryRoot,
        });

        assert.deepStrictEqual(result.failed, []);

        const contents = yield* fs.readFileString(
          `${repositoryRoot}/${directory}/src/Migrations.ts`,
        );

        assert.include(
          contents,
          `const targetPath = ${JSON.stringify(directory)}`,
        );
        assert.include(contents, "`${targetPath}/src/migrations`");
      }).pipe(Effect.provide(applyLayer)),
    );

    it.effect("CAFE links deployment exports from moved packages", () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const recipes = yield* RecipeResolver;
        const blueprints = yield* BlueprintResolver;
        const plans = yield* Planner;
        const applies = yield* Applier;
        const repositoryRoot = "/repo";
        const client = "apps/frontend/site";
        const worker = "apps/backend/worker";

        const config = new StackConfig({
          name: "deployment",
          runtime: { _tag: "bun" },
        });

        for (const [directory, name] of [
          [client, "client-foldkit-web"],
          [worker, "cloudflare-worker-api"],
        ]) {
          yield* fs.makeDirectory(`${repositoryRoot}/${directory}`, {
            recursive: true,
          });
          yield* fs.writeFileString(
            `${repositoryRoot}/${directory}/package.json`,
            JSON.stringify({ name }),
          );
        }

        const selection = yield* recipes.resolve(
          {
            targets: [target("workspace", "root", "workspace-alchemy-cafe")],
          },
          { config, providerStrategy: { _tag: "fail-on-ambiguous" } },
        );

        const blueprint = yield* blueprints.resolve(selection, config);
        const plan = yield* plans.build({ blueprint, config, repositoryRoot });

        const result = yield* applies.apply({
          apply: new Apply({ plan, decisions: [] }),
          repositoryRoot,
        });

        assert.deepStrictEqual(result.failed, []);

        for (const directory of [client, worker]) {
          assert.isTrue(
            yield* fs.exists(`${repositoryRoot}/${directory}/alchemy.ts`),
          );
          assert.include(
            yield* fs.readFileString(
              `${repositoryRoot}/${directory}/package.json`,
            ),
            '"./alchemy": "./alchemy.ts"',
          );
        }

        const root = yield* fs.readFileString(`${repositoryRoot}/package.json`);
        assert.include(root, '"client-foldkit-web": "workspace:*"');
        assert.include(root, '"cloudflare-worker-api": "workspace:*"');
        assert.isFalse(yield* fs.exists(`${repositoryRoot}/apps/client`));
        assert.isFalse(yield* fs.exists(`${repositoryRoot}/apps/web`));
        assert.isFalse(yield* fs.exists(`${repositoryRoot}/apps/api`));
      }).pipe(Effect.provide(applyLayer)),
    );
  });
});
