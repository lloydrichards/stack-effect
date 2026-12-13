import { NodeServices } from "@effect/platform-node";
import { assert, describe, layer } from "@effect/vitest";
import { EFFECT_VERSION } from "@repo/catalog-official/dependencies";
import { Effect, FileSystem, Schema } from "effect";
import { labsCatalogArgs } from "./fixtures/labs-source";
import { CLI } from "./harness";

/**
 * Acceptance tests for `stack-effect add`.
 *
 * Each test scaffolds a project first, then adds modules and verifies
 * the result is a working project.
 */
describe("add", () => {
  layer(CLI.layer)("layer", (it) => {
    it.effect(
      "upgrades the previous stock Vite+ dev script when adding a second MCP UI",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const fs = yield* FileSystem.FileSystem;
          const name = "mcp-ui-upgrade";
          const root = `${cli.workdir}/${name}`;
          const manifestPath = `${root}/package.json`;

          yield* cli.run(
            "create",
            name,
            ...labsCatalogArgs,
            "--root",
            cli.workdir,
            "--runtime",
            "bun",
            "--monorepo",
            "vite-plus",
            "--target",
            "mcp-ui/dashboard:mcp-ui-lit",
            "--yes",
            "--no-git",
          );
          yield* cli.expectExitCode(0);

          const decodeManifest = Schema.decodeUnknownEffect(
            Schema.fromJsonString(
              Schema.Struct({
                scripts: Schema.Struct({ dev: Schema.String }),
                workspaces: Schema.Array(Schema.String),
              }),
            ),
          );

          const encodeScript = Schema.encodeEffect(
            Schema.fromJsonString(Schema.String),
          );

          const contents = yield* fs.readFileString(manifestPath);
          const current = yield* decodeManifest(contents);
          const originalScript = yield* encodeScript(current.scripts.dev);

          const writeDev = (script: string) =>
            encodeScript(script).pipe(
              Effect.flatMap((encoded) =>
                fs.writeFileString(
                  manifestPath,
                  contents.replace(originalScript, encoded),
                ),
              ),
            );

          const previous = "vp run -r --parallel --no-cache dev";

          const addReports = [
            "add",
            "--root",
            root,
            "--target",
            "mcp-ui/reports:mcp-ui-foldkit",
            "--yes",
            "--trust",
          ];

          yield* writeDev(`${previous} --filter server-mcp`);
          const preview = yield* cli.run(...addReports, "--dry-run");
          yield* cli.expectExitCode(0);
          assert.include(preview.stdout, "merge: scripts dev");

          yield* writeDev(previous);
          yield* cli.run(...addReports);
          yield* cli.expectExitCode(0);

          const upgraded = yield* decodeManifest(
            yield* fs.readFileString(manifestPath),
          );

          assert.equal(upgraded.scripts.dev, current.scripts.dev);
          assert.include(upgraded.workspaces, "apps/reports");
        }).pipe(Effect.provide(NodeServices.layer)),
    );

    it.effect(
      "extends an edited GraphQL guide using the saved Labs catalog",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const fs = yield* FileSystem.FileSystem;
          const name = "graphql-guides";
          const root = `${cli.workdir}/${name}`;
          const index = `${root}/.docs/README.md`;
          const guide = `${root}/.docs/development/graphql.md`;

          yield* cli.run(
            "init",
            name,
            ...labsCatalogArgs,
            "--root",
            cli.workdir,
            "--typescript",
            "6",
            "--yes",
            "--no-git",
          );
          yield* cli.expectExitCode(0);
          assert.isFalse(yield* fs.exists(guide));
          assert.notInclude(
            yield* fs.readFileString(index),
            "development/graphql.md",
          );

          const add = ["add", "--root", root, "--yes", "--trust"];
          yield* cli.run(...add, "--target", "server/api:server-graphql-query");
          yield* cli.expectExitCode(0);
          const query = yield* fs.readFileString(guide);
          assert.include(query, "## Query the local catalog");
          assert.notInclude(query, "GET /upstream-items/:id");
          assert.isFalse(yield* fs.exists(`${root}/apps/api/GRAPHQL.md`));

          const edited = query.replace(
            "## Query the local catalog",
            "## Query the local catalog\n\nUse our product catalog.",
          );

          const handbook = (yield* fs.readFileString(index)).replace(
            "[GraphQL](",
            "[API handbook](",
          );

          assert.include(handbook, "[API handbook](");
          assert.lengthOf(
            handbook.match(/development\/graphql\.md\)/gu) ?? [],
            1,
          );
          yield* fs.writeFileString(guide, edited);
          yield* fs.writeFileString(index, handbook);
          const legacy = `${root}/apps/api/GRAPHQL-CLIENT.md`;
          yield* fs.writeFileString(legacy, "# Our upstream settings\n");

          const targets = [
            ...add,
            "--target",
            "server/api:server-graphql-client",
            "--target",
            "server/catalog/search:server-graphql-query",
          ];

          yield* cli.run(...targets);
          yield* cli.expectExitCode(0);
          const expanded = yield* fs.readFileString(guide);
          assert.include(expanded, "Use our product catalog.");
          assert.notInclude(expanded, "<!-- stack-effect:");
          assert.lengthOf(
            expanded.match(/^## Query the local catalog$/gmu) ?? [],
            1,
          );
          assert.include(expanded, "GET /upstream-items/:id");
          assert.strictEqual(yield* fs.readFileString(index), handbook);
          assert.strictEqual(
            yield* fs.readFileString(legacy),
            "# Our upstream settings\n",
          );
          assert.isTrue(
            yield* fs.exists(`${root}/apps/catalog/search/src/api/GraphQL.ts`),
          );
          assert.isFalse(
            yield* fs.exists(`${root}/apps/catalog/search/GRAPHQL.md`),
          );

          yield* cli.run(...targets);
          yield* cli.expectExitCode(0);
          assert.strictEqual(yield* fs.readFileString(guide), expanded);
          assert.strictEqual(yield* fs.readFileString(index), handbook);
        }).pipe(Effect.provide(NodeServices.layer)),
    );

    it.effect("runs the Task Planner scratchpad without shipping tests", () =>
      Effect.gen(function* () {
        const cli = yield* CLI;
        const name = "task-plan-demo";
        const testPath = "src/TaskPlan.test.ts";

        yield* cli.run(
          "create",
          name,
          ...labsCatalogArgs,
          "--target",
          "package-library/task-plan:package-task-plan",
          "--runtime",
          "bun",
          "--root",
          cli.workdir,
          "--yes",
          "--no-git",
        );
        yield* cli.expectExitCode(0);

        const fs = yield* FileSystem.FileSystem;

        const cases = yield* fs.readFileString(
          new URL("./fixtures/task-plan.test.ts.txt", import.meta.url).pathname,
        );

        yield* cli.withinProject(
          `${name}/packages/task-plan`,
          function* (planner) {
            yield* planner.expectFileNotExists(testPath);

            yield* planner.expectCommandSucceeds(
              "Task Planner scratchpad",
              "bun",
              "run",
              "scratch",
            );
            yield* planner.writeFile(
              "task-plan-export.ts",
              `import assert from "node:assert/strict";
import { planTasks } from "@repo/task-plan/TaskPlan";
assert.equal(typeof planTasks, "function");
`,
            );
            yield* planner.expectCommandSucceeds(
              "Task Planner package export",
              "bun",
              "task-plan-export.ts",
            );

            yield* planner.writeFile(testPath, cases);
            yield* planner.expectCommandSucceeds(
              "generated Task Planner cases",
              "bun",
              "run",
              "vitest",
              "run",
              testPath,
            );
          },
        );
      }).pipe(Effect.provide(NodeServices.layer)),
    );

    for (const layout of [
      { name: "planner-compiled", files: '["dist"]', consumer: "node" },
      {
        name: "planner-wildcard",
        files: '["*", "!scratchpad.ts"]',
        consumer: "node",
      },
      {
        name: "planner-nested-ignore",
        files: '["*", "!scratchpad.ts"]',
        consumer: "node",
        rootExport: "./lib/dist/src/main.js",
        outDir: "lib/dist",
        ignore: "lib/.npmignore",
        refusal: "a nested pack ignore can omit the compiled export",
      },
      {
        name: "planner-no-maps",
        files: '["dist", "src", "!dist/**/*.map"]',
        consumer: "node",
      },
      {
        name: "planner-source",
        files: '["dist", "src", "!dist/**/*.js"]',
        consumer: "bun",
      },
      {
        name: "planner-anchored",
        files: '["dist", "src", "!/dist/src/TaskPlan.js"]',
        consumer: "bun",
      },
      {
        name: "planner-basename",
        files: '["dist", "src", "!TaskPlan.js"]',
        consumer: "bun",
      },
      {
        name: "planner-exact-exclusion",
        files: '["dist", "src", "!dist/src/TaskPlan.js", "/dist/**/*.js"]',
        consumer: "bun",
      },
      {
        name: "planner-directory-only",
        files:
          '["dist", "src", "dist/src/TaskPlan.js/", "!dist/src/TaskPlan*.js"]',
        consumer: "bun",
      },
      {
        name: "planner-directory-glob",
        files:
          '["dist", "src", "!dist/**/*.js", "dist/*/", "dist/src/main.js"]',
        consumer: "bun",
        rootExport: "./dist/src/main.js",
      },
      {
        name: "planner-case-mismatch",
        files: '["dist", "src", "!DIST/src/TaskPlan.js", "/dist/**/*.js"]',
        consumer: "node",
        refusal: "pack rules disagree on the case of an exact exclusion",
      },
      {
        name: "planner-source-only",
        files: '["src"]',
        consumer: "bun",
        outDir: "build",
      },
      {
        name: "planner-narrow-include",
        files: '["dist"]',
        consumer: "node",
        include: "src/main.ts",
        refusal: "TypeScript does not include its source",
      },
    ] as const) {
      it.effect(
        "refusal" in layout
          ? `rejects a compiled export when ${layout.refusal}`
          : `publishes TaskPlan when an existing library packs ${layout.files}`,
        () =>
          Effect.gen(function* () {
            const cli = yield* CLI;
            const fs = yield* FileSystem.FileSystem;
            const { name } = layout;
            yield* cli.run(
              "create",
              name,
              ...labsCatalogArgs,
              "--target",
              "package-library/library:package-library-publish",
              "--runtime",
              "bun",
              "--root",
              cli.workdir,
              "--yes",
              "--no-git",
            );
            yield* cli.expectExitCode(0);

            const libraryPath = `${cli.workdir}/${name}/packages/library`;

            const rootExport =
              "rootExport" in layout
                ? layout.rootExport
                : layout.consumer === "node"
                  ? "./dist/src/main.js"
                  : "./src/main.ts";

            const manifestPath = `${libraryPath}/package.json`;
            const manifest = yield* fs.readFileString(manifestPath);
            yield* fs.writeFileString(
              manifestPath,
              manifest
                .replace("./dist/index.js", rootExport)
                .replace(
                  /"files": \[\s*"dist\/\*\*\/\*\.js",\s*"dist\/\*\*\/\*\.d\.ts"\s*\]/u,
                  `"files": ${layout.files}`,
                ),
            );
            const tsconfigPath = `${libraryPath}/tsconfig.build.json`;
            const tsconfig = yield* fs.readFileString(tsconfigPath);
            const outDir = "outDir" in layout ? layout.outDir : "dist";

            const include =
              "include" in layout ? layout.include : "src/**/*.ts";

            yield* fs.writeFileString(
              tsconfigPath,
              `// Keep emitted paths relative to the package root.\n${tsconfig
                .replace('"rootDir": "src"', '"rootDir": "."')
                .replace('"outDir": "dist"', `"outDir": "${outDir}"`)
                .replace('"src/**/*.ts"', `"${include}"`)}`,
            );
            yield* fs.rename(
              `${libraryPath}/src/index.ts`,
              `${libraryPath}/src/main.ts`,
            );

            if ("ignore" in layout) {
              yield* fs.makeDirectory(`${libraryPath}/lib`);
              yield* fs.writeFileString(
                `${libraryPath}/${layout.ignore}`,
                "*.js\n!main.js\n",
              );
            }

            yield* cli.run(
              "add",
              ...labsCatalogArgs,
              "--target",
              "package-library/library:package-task-plan",
              "--root",
              `${cli.workdir}/${name}`,
              "--yes",
            );

            if ("refusal" in layout) {
              yield* cli.expectExitCode(1);
              const unchanged = yield* fs.readFileString(manifestPath);
              assert.notInclude(unchanged, '"./TaskPlan"');

              if ("ignore" in layout) {
                yield* cli.withinProject(
                  `${name}/packages/library`,
                  function* (library) {
                    yield* library.writeFile(
                      "src/TaskPlan.ts",
                      "export const sample = 1;\n",
                    );
                    yield* library.expectBuildSucceeds();
                    yield* library.expectFileExists("lib/dist/src/TaskPlan.js");

                    const packed = yield* library.exec(
                      "npm",
                      "pack",
                      "--dry-run",
                      "--json",
                    );

                    assert.equal(packed.exitCode, 0, packed.stderr);
                    assert.include(
                      packed.stdout,
                      '"path": "lib/dist/src/main.js"',
                    );
                    assert.notInclude(
                      packed.stdout,
                      '"path": "lib/dist/src/TaskPlan.js"',
                    );
                  },
                );
              }

              return;
            }

            yield* cli.expectExitCode(0);

            const consumerPath = `${cli.workdir}/${name}-consumer`;
            yield* fs.makeDirectory(consumerPath);
            yield* cli.withinProject(
              `${name}/packages/library`,
              function* (library) {
                yield* library.expectCommandSucceeds(
                  "Scratchpad",
                  "bun",
                  "run",
                  "scratch",
                );
                yield* library.expectBuildSucceeds();
                yield* library.expectCommandSucceeds(
                  "Pack library",
                  "npm",
                  "pack",
                  "--pack-destination",
                  consumerPath,
                );
              },
            );

            yield* cli.withinProject(`${name}-consumer`, function* (consumer) {
              yield* consumer.writeFile(
                "package.json",
                `{
  "type": "module",
  "dependencies": { "@repo/library": "file:./repo-library-0.0.0.tgz" }
}`,
              );
              yield* consumer.expectInstallSucceeds();
              yield* consumer.writeFile(
                "verify.mjs",
                `import assert from "node:assert/strict";
import { greet } from "@repo/library";
import { planTasks, Tasks } from "@repo/library/TaskPlan";
import { Effect, Schema } from "effect";

const tasks = Schema.decodeUnknownSync(Tasks)([
  { id: "publish", prerequisites: ["build"] },
  { id: "build", prerequisites: [] },
]);
assert.equal(typeof greet, "function");
assert.ok(import.meta.resolve("@repo/library/TaskPlan").endsWith(${layout.consumer === "node" ? '".js"' : '".ts"'}));
assert.deepEqual(Effect.runSync(planTasks(tasks)), ["build", "publish"]);
`,
              );
              yield* consumer.expectCommandSucceeds(
                "Import packed TaskPlan",
                layout.consumer,
                "verify.mjs",
              );
            });
          }).pipe(Effect.provide(NodeServices.layer)),
      );
    }

    it.effect("runs the offline GitHub issue demo without shipping tests", () =>
      Effect.gen(function* () {
        const cli = yield* CLI;
        const name = "github-issue-demo";

        yield* cli.run(
          "create",
          name,
          ...labsCatalogArgs,
          "--target",
          "server/:server-github-issue-label",
          "--runtime",
          "bun",
          "--root",
          cli.workdir,
          "--yes",
          "--no-git",
        );
        yield* cli.expectExitCode(0);

        yield* cli.withinProject(`${name}/apps/server-api`, function* (server) {
          yield* server.expectFileNotExists("src/webhooks/github.test.ts");

          const fixture = yield* server.exec("bun", "run", "fixture:github");
          assert.equal(fixture.exitCode, 0, fixture.stderr);
          assert.deepEqual(fixture.stdout.trim().split(/\r?\n/), [
            "Would add triage to demo/repo#3",
            "Opened issue: HTTP 204",
            "Would add triage to demo/repo#3",
            "Replay of the same issue: HTTP 204",
            "Closed issue: HTTP 204",
            "Tampered delivery: HTTP 401",
            "Malformed issue event: HTTP 400",
            "Oversized delivery: HTTP 413",
          ]);
        });
      }),
    );

    it.effect(
      "requires an Effect upgrade before adding targets or Cluster Counter to an Effect 4.1.7 npm project",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const fs = yield* FileSystem.FileSystem;
          const name = "cluster-counter-upgrade";
          const root = `${cli.workdir}/${name}`;
          yield* cli.run(
            "create",
            name,
            ...labsCatalogArgs,
            "--root",
            cli.workdir,
            "--target",
            "server/:server-http-api",
            "--runtime",
            "node",
            "--package-manager",
            "npm",
            "--yes",
            "--no-git",
          );
          yield* cli.expectExitCode(0);

          const manifests = yield* Effect.forEach(
            [
              `${root}/package.json`,
              `${root}/apps/server-api/package.json`,
              `${root}/packages/domain/package.json`,
            ],
            (path) =>
              fs.readFileString(path).pipe(
                Effect.map((current) => ({
                  path,
                  current,
                  older: current.replaceAll(`"${EFFECT_VERSION}"`, '"4.1.7"'),
                })),
              ),
          );

          yield* Effect.forEach(manifests, ({ path, older }) =>
            fs.writeFileString(path, older),
          );

          const addCli = [
            "add",
            "--root",
            root,
            "--target",
            "cli/tools",
            "--yes",
            "--trust",
          ];

          const blockedCli = yield* cli.run(...addCli);
          assert.equal(
            blockedCli.exitCode,
            1,
            blockedCli.stdout + blockedCli.stderr,
          );
          assert.include(
            blockedCli.stderr,
            `effect from 4.1.7 to ${EFFECT_VERSION}`,
          );
          assert.include(
            blockedCli.stderr,
            `override for @effect/platform-node-shared to ${EFFECT_VERSION}`,
          );
          assert.isFalse(yield* fs.exists(`${root}/apps/tools/package.json`));

          const add = [
            "add",
            "--root",
            root,
            "--target",
            "server/api:server-cluster-counter",
            "--yes",
            // The saved Labs source makes install wait for consent.
            "--trust",
          ];

          const preview = yield* cli.run(...add, "--dry-run");
          assert.strictEqual(
            preview.exitCode,
            0,
            preview.stdout + preview.stderr,
          );
          assert.include(preview.stdout, "dependencies.effect");
          const rejected = yield* cli.run(...add);
          assert.strictEqual(
            rejected.exitCode,
            1,
            rejected.stdout + rejected.stderr,
          );
          assert.match(
            rejected.stdout + rejected.stderr,
            /required dependency conflicts/,
          );
          // The conflict names the module whose dependency it raised.
          assert.include(
            rejected.stdout + rejected.stderr,
            "from server/api:server-cluster-counter",
          );
          assert.deepStrictEqual(
            yield* Effect.forEach(manifests, ({ path }) =>
              fs.readFileString(path),
            ),
            manifests.map(({ older }) => older),
          );
          assert.isFalse(
            yield* fs.exists(`${root}/apps/server-api/src/cluster/Runner.ts`),
          );

          yield* Effect.forEach(manifests, ({ path, current }) =>
            fs.writeFileString(path, current),
          );
          yield* cli.run(...add);
          yield* cli.expectExitCode(0);
          yield* cli.run(...addCli);
          yield* cli.expectExitCode(0);
          yield* cli.withinProject(name, function* (project) {
            yield* project.expectFileContaining(
              "apps/tools/package.json",
              `"effect": "${EFFECT_VERSION}"`,
            );
            yield* project.expectFileContaining(
              "apps/server-api/package.json",
              `"@effect/sql-sqlite-node": "${EFFECT_VERSION}"`,
            );
            yield* project.expectFileContaining(
              ".docs/development/cluster.md",
              "@effect/platform-node-shared",
            );
            yield* project.expectFileContaining(
              ".docs/development/cluster.md",
              "`pnpm-workspace.yaml`",
            );
            yield* project.expectFileContaining(
              ".docs/README.md",
              "[Cluster counters](development/cluster.md)",
            );
            yield* project.expectFileNotContaining(
              ".docs/development/cluster.md",
              "COUNTER_SERVER_URL",
            );
            yield* project.expectFileNotExists("apps/server-api/CLUSTER.md");
            yield* project.expectTypeCheckPasses("npm");
          });
        }).pipe(Effect.provide(NodeServices.layer)),
      { timeout: 120_000 },
    );

    it.effect(
      "requires root npm peer overrides before adding the first Foldkit app",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const fs = yield* FileSystem.FileSystem;
          const name = "foldkit-npm-add";
          const root = `${cli.workdir}/${name}`;
          const manifestPath = `${root}/package.json`;
          yield* cli.run(
            "create",
            name,
            "--root",
            cli.workdir,
            "--target",
            "server/api:server-http-api",
            "--runtime",
            "node",
            "--package-manager",
            "npm",
            "--yes",
            "--no-git",
          );
          yield* cli.expectExitCode(0);

          const contents = yield* fs.readFileString(manifestPath);

          const JsonObject = Schema.fromJsonString(
            Schema.Record(Schema.String, Schema.Json),
            { space: 2 },
          );

          const original = yield* Schema.decodeEffect(JsonObject)(contents);

          const legacy = yield* Schema.encodeEffect(JsonObject)({
            ...original,
            overrides: { "@effect/platform-node-shared": EFFECT_VERSION },
          });

          yield* fs.writeFileString(manifestPath, legacy);

          const addFoldkit = [
            "add",
            "--root",
            root,
            "--target",
            "client-foldkit/web:client-foldkit-http-api",
            "--yes",
          ];

          const rejected = yield* cli.run(...addFoldkit);
          assert.equal(rejected.exitCode, 1, rejected.stdout + rejected.stderr);
          assert.include(
            rejected.stderr,
            'overrides["foldkit"]["@effect/platform-browser"]',
          );
          assert.include(
            rejected.stderr,
            'overrides["@foldkit/vite-plugin"]["effect"]',
          );
          assert.equal(yield* fs.readFileString(manifestPath), legacy);
          assert.isFalse(yield* fs.exists(`${root}/apps/web/package.json`));

          yield* fs.writeFileString(manifestPath, contents);
          yield* cli.run(...addFoldkit);
          yield* cli.expectExitCode(0);
          yield* cli.withinProject(name, function* (project) {
            yield* project.expectTypeCheckPasses("npm");
          });
        }).pipe(Effect.provide(NodeServices.layer)),
      { timeout: 120_000 },
    );

    for (const [moduleId, feature] of [
      ["client-foldkit-http-rpc", "ticks"],
      ["client-foldkit-ws-presence", "presence"],
      ["client-foldkit-chat", "chat"],
    ] as const) {
      it.effect(
        `rejects ${moduleId} on a released Foldkit version before changing project files`,
        () =>
          Effect.gen(function* () {
            const cli = yield* CLI;
            const fs = yield* FileSystem.FileSystem;
            const name = `foldkit-legacy-${feature}`;
            const root = `${cli.workdir}/${name}`;
            yield* cli.run(
              "create",
              name,
              "--root",
              cli.workdir,
              "--target",
              "client-foldkit/app",
              "--target",
              "package/domain:domain-rpc-contracts",
              "--lint",
              "biome",
              "--yes",
              "--no-git",
            );
            yield* cli.expectExitCode(0);
            const manifestPath = `${root}/apps/app/package.json`;
            const manifest = yield* fs.readFileString(manifestPath);
            assert.include(manifest, '"foldkit": "0.170.0"');
            yield* fs.writeFileString(
              manifestPath,
              manifest.replace('"foldkit": "0.170.0"', '"foldkit": "0.165.0"'),
            );

            const paths = [
              manifestPath,
              `${root}/apps/app/src/main.ts`,
              `${root}/stack.effect.json`,
              `${root}/bun.lock`,
            ];

            const before = yield* Effect.forEach(paths, (path) =>
              fs.readFileString(path),
            );

            const result = yield* cli.run(
              "add",
              "--yes",
              "--root",
              root,
              "--target",
              `client-foldkit/app:${moduleId}`,
            );

            assert.strictEqual(
              result.exitCode,
              1,
              result.stdout + result.stderr,
            );
            assert.match(result.stdout + result.stderr, /conflict/i);

            const after = yield* Effect.forEach(paths, (path) =>
              fs.readFileString(path),
            );

            assert.deepStrictEqual(after, before);
            assert.isFalse(
              yield* fs.exists(`${root}/apps/app/src/features/${feature}.ts`),
            );
            assert.isFalse(yield* fs.exists(`${root}/apps/server-api`));
            yield* fs.writeFileString(manifestPath, manifest);
            yield* cli.run(
              "add",
              "--yes",
              "--root",
              root,
              "--target",
              `client-foldkit/app:${moduleId}`,
            );
            yield* cli.expectExitCode(0);
            yield* cli.withinProject(name, function* (project) {
              yield* project.expectTypeCheckPasses();
            });
          }).pipe(Effect.provide(NodeServices.layer)),
        { timeout: 120_000 },
      );
    }

    it.effect(
      "fails fast when --yes --target is missing a value",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;

          yield* cli.run("add", "--yes", "--target");
          yield* cli.expectExitCode(1);
          yield* cli.expectErrorContaining("Missing value for");
        }).pipe(Effect.provide(CLI.layer)),
      { timeout: 30_000 },
    );

    it.effect(
      "prints why a --catalog selection is invalid under its message",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;

          yield* cli.run(
            "create",
            "insecure-catalog",
            "--yes",
            "--catalog",
            "mine=http://example.com/v1.json",
          );
          yield* cli.expectExitCode(1);
          yield* cli.expectErrorContaining(
            "Invalid --catalog selection\n  Caused by: Catalog URL must use https unless it targets a loopback host: http://example.com/v1.json",
          );
        }).pipe(Effect.provide(CLI.layer)),
      { timeout: 30_000 },
    );

    it.effect(
      "adds a domain-api-contracts module to a package target",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const root = `${cli.workdir}/add-test`;

          yield* cli.run("init", "add-test", "--yes", "--root", cli.workdir);
          yield* cli.expectExitCode(0);

          yield* cli.run(
            "add",
            "--yes",
            "--root",
            root,
            "--target",
            "package/domain:domain-api-contracts",
          );
          yield* cli.expectExitCode(0);

          yield* cli.withinProject("add-test", function* (project) {
            yield* project.expectFileExists("packages/domain/package.json");
            yield* project.expectTypeCheckPasses();
          });
        }).pipe(Effect.provide(CLI.layer)),
      { timeout: 90_000 },
    );

    it.effect(
      "generates Node-compatible package, HTTP server, MCP server, and CLI targets",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const root = `${cli.workdir}/node-targets`;

          yield* cli.run(
            "init",
            "node-targets",
            "--yes",
            "--runtime",
            "node",
            "--root",
            cli.workdir,
          );
          yield* cli.expectExitCode(0);

          yield* Effect.forEach(
            [
              "package/domain:domain-api-contracts",
              "server/:server-http-api",
              "server/:server-chat-rpc",
              "server-mcp/mcp",
              "cli/:cli-command-hello",
            ],
            (target) =>
              Effect.gen(function* () {
                yield* cli.run(
                  "add",
                  "--yes",
                  "--root",
                  root,
                  "--target",
                  target,
                );
                yield* cli.expectExitCode(0);
              }),
            { discard: true },
          );

          yield* cli.withinProject("node-targets", function* (project) {
            yield* Effect.forEach(
              [
                "packages/domain/package.json",
                "apps/server-api/package.json",
                "apps/mcp/package.json",
                "apps/cli-app/package.json",
              ],
              (packageJson) =>
                project.expectFileContaining(
                  packageJson,
                  /^(?![\s\S]*@types\/bun)[\s\S]*$/,
                ),
              { discard: true },
            );

            yield* project.expectFileContaining(
              "apps/server-api/src/index.ts",
              'from "@effect/platform-node"',
            );
            yield* project.expectFileContaining(
              "apps/server-api/src/runtime/ChatSessions.ts",
              'from "@effect/platform-node/NodeCrypto"',
            );
            yield* project.expectFileContaining(
              "apps/server-api/src/runtime/ChatSessions.ts",
              /^(?![\s\S]*@effect\/platform-bun)[\s\S]*$/,
            );
            yield* project.expectFileContaining(
              "apps/cli-app/src/index.ts",
              'from "@effect/platform-node"',
            );
            yield* project.expectTypeCheckPasses("pnpm");
            yield* project.expectBuildSucceeds("pnpm");
          });
        }).pipe(Effect.provide(CLI.layer)),
      { timeout: 180_000 },
    );

    it.effect(
      "generates the React Vite alias without diagnostic suppressions",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const root = `${cli.workdir}/impl-test`;

          yield* cli.run("init", "impl-test", "--yes", "--root", cli.workdir);
          yield* cli.expectExitCode(0);

          yield* cli.run(
            "add",
            "--yes",
            "--root",
            root,
            "--target",
            "client-react/:client-react-http-api",
          );
          yield* cli.expectExitCode(0);

          yield* cli.withinProject("impl-test", function* (project) {
            yield* project.expectFileContaining(
              "apps/client/vite.config.ts",
              'fileURLToPath(new URL("./src", import.meta.url))',
            );
            yield* project.expectFileNotContaining(
              "apps/client/vite.config.ts",
              "@effect-diagnostics",
            );
            yield* project.expectFileNotContaining(
              "apps/client/vite.config.ts",
              "effecttsgo/node-builtin-import",
            );
          });
        }).pipe(Effect.provide(CLI.layer)),
      { timeout: 90_000 },
    );

    it.effect(
      "allows client module when implied server target already exists (issue #78)",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const root = `${cli.workdir}/impl-exists`;

          yield* cli.run("init", "impl-exists", "--yes", "--root", cli.workdir);
          yield* cli.expectExitCode(0);

          yield* cli.run(
            "add",
            "--yes",
            "--root",
            root,
            "--target",
            "package/domain:domain-api-contracts",
          );
          yield* cli.expectExitCode(0);

          yield* cli.run(
            "add",
            "--yes",
            "--root",
            root,
            "--target",
            "server/:server-http-api",
          );
          yield* cli.expectExitCode(0);

          yield* cli.run(
            "add",
            "--yes",
            "--root",
            root,
            "--target",
            "client-react/:client-react-http-api",
            "--dry-run",
          );
          yield* cli.expectExitCode(0);
        }).pipe(Effect.provide(CLI.layer)),
      { timeout: 90_000 },
    );

    it.effect(
      "adding server module with required-module dep on package/domain succeeds (issue #76)",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const root = `${cli.workdir}/dep-test`;

          yield* cli.run("init", "dep-test", "--yes", "--root", cli.workdir);
          yield* cli.expectExitCode(0);

          yield* cli.run(
            "add",
            "--yes",
            "--root",
            root,
            "--target",
            "server/:server-chat-rpc",
          );
          yield* cli.expectExitCode(0);

          yield* cli.withinProject("dep-test", function* (project) {
            yield* project.expectFileExists("packages/domain/package.json");
            yield* project.expectFileExists("apps/server-api/package.json");
          });
        }).pipe(Effect.provide(CLI.layer)),
      { timeout: 90_000 },
    );

    it.effect(
      "ai module scaffolds with correct domain-chat-contracts dependency (issue #77)",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const root = `${cli.workdir}/ai-test`;

          yield* cli.run("init", "ai-test", "--yes", "--root", cli.workdir);
          yield* cli.expectExitCode(0);

          yield* cli.run(
            "add",
            "--yes",
            "--root",
            root,
            "--target",
            "package-ai/ai:package-ai-core",
          );
          yield* cli.expectExitCode(0);

          yield* cli.withinProject("ai-test", function* (project) {
            yield* project.expectFileExists("packages/ai/package.json");
            yield* project.expectFileExists("packages/domain/package.json");
            yield* project.expectTypeCheckPasses();
          });
        }).pipe(Effect.provide(CLI.layer)),
      { timeout: 90_000 },
    );

    it.effect(
      "math toolkit preserves conventional exponent precedence",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const root = `${cli.workdir}/math-test`;

          yield* cli.run("init", "math-test", "--yes", "--root", cli.workdir);
          yield* cli.expectExitCode(0);

          yield* cli.run(
            "add",
            "--yes",
            "--root",
            root,
            "--target",
            "package-ai/ai:package-ai-toolkit-math",
          );
          yield* cli.expectExitCode(0);

          yield* cli.withinProject("math-test", function* (project) {
            yield* project.writeFile(
              "packages/ai/math-smoke.ts",
              `import { Effect, Stream } from "effect";
import { MathToolkit, MathToolkitHandlers } from "./src/toolkits/MathToolkit";

const cases = [
  ["-2 ^ 2", "-4"],
  ["(-2) ^ 2", "4"],
  ["2 ^ -2", "0.25"],
  ["2 ^ 3 ^ 2", "512"],
] as const;

await Effect.runPromise(
  Effect.forEach(cases, ([expression, expected]) =>
    Effect.gen(function* () {
      const toolkit = yield* MathToolkit;
      const stream = yield* toolkit.handle("calculate", { expression });
      const results = yield* Stream.runCollect(stream);
      const actual = results[0]?.result;
      if (actual !== expected) {
        return yield* Effect.dieMessage(
          expression + ": expected " + expected + ", got " + actual,
        );
      }
    }),
  ).pipe(Effect.provide(MathToolkitHandlers)),
);
`,
            );
            yield* project.expectCommandSucceeds(
              "Math toolkit smoke test",
              "bun",
              "packages/ai/math-smoke.ts",
            );
          });
        }).pipe(Effect.provide(CLI.layer)),
      { timeout: 90_000 },
    );

    it.effect(
      "chat ask command scaffolds CLI driver and AI dependencies",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const root = `${cli.workdir}/ask-test`;

          yield* cli.run("init", "ask-test", "--yes", "--root", cli.workdir);
          yield* cli.expectExitCode(0);

          yield* cli.run(
            "add",
            "--yes",
            "--root",
            root,
            "--target",
            "cli/:cli-command-chat-ask",
          );
          yield* cli.expectExitCode(0);

          yield* cli.withinProject("ask-test", function* (project) {
            yield* project.expectDirectoryExactly("apps", ["cli-app"]);
            yield* project.expectFileExists("apps/cli-app/src/commands/ask.ts");
            yield* project.expectFileExists(
              "apps/cli-app/src/chat/ChatDriver.ts",
            );
            yield* project.expectFileExists("packages/ai/package.json");
            yield* project.expectFileExists("packages/domain/package.json");
            yield* project.expectFileContaining(
              "apps/cli-app/src/index.ts",
              "ask",
            );
            yield* project.expectFileContaining(
              "apps/cli-app/package.json",
              '"@repo/ai": "workspace:*"',
            );
            yield* project.expectFileContaining(
              "apps/cli-app/package.json",
              '"@repo/domain": "workspace:*"',
            );
            yield* project.expectTypeCheckPasses();
          });
        }).pipe(Effect.provide(CLI.layer)),
      { timeout: 120_000 },
    );

    it.effect(
      "terminal chat command scaffolds interactive CLI chat without ask command",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const root = `${cli.workdir}/terminal-chat-test`;

          yield* cli.run(
            "init",
            "terminal-chat-test",
            "--yes",
            "--root",
            cli.workdir,
          );
          yield* cli.expectExitCode(0);

          yield* cli.run(
            "add",
            "--yes",
            "--root",
            root,
            "--target",
            "cli/custom:cli-command-chat-terminal",
          );
          yield* cli.expectExitCode(0);

          yield* cli.withinProject("terminal-chat-test", function* (project) {
            yield* project.expectDirectoryExactly("apps", ["custom"]);
            yield* project.expectFileExists("apps/custom/src/commands/chat.ts");
            yield* project.expectFileExists(
              "apps/custom/src/chat/TerminalChat.ts",
            );
            yield* project.expectFileExists(
              "apps/custom/src/chat/ChatDriver.ts",
            );
            yield* project.expectFileExists("packages/ai/package.json");
            yield* project.expectFileExists("packages/domain/package.json");
            yield* project.expectFileContaining(
              "apps/custom/src/index.ts",
              "chat",
            );
            yield* project.expectFileContaining(
              "apps/custom/package.json",
              '"@repo/ai": "workspace:*"',
            );
            yield* project.expectFileContaining(
              "apps/custom/package.json",
              '"@repo/domain": "workspace:*"',
            );
            yield* project.expectFileContaining(
              "apps/custom/package.json",
              '"effect-boxes": "^0.18.1"',
            );
            yield* project.expectFileNotExists(
              "apps/custom/src/commands/ask.ts",
            );
            yield* project.expectFileNotExists("apps/server-api/package.json");
            yield* project.expectTypeCheckPasses();
          });
        }).pipe(Effect.provide(CLI.layer)),
      { timeout: 120_000 },
    );

    it.effect(
      "client-foldkit target scaffolds with rest module when server exists",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const root = `${cli.workdir}/foldkit-test`;

          yield* cli.run(
            "init",
            "foldkit-test",
            "--yes",
            "--root",
            cli.workdir,
          );
          yield* cli.expectExitCode(0);

          yield* cli.run(
            "add",
            "--yes",
            "--root",
            root,
            "--target",
            "package/domain:domain-api-contracts",
          );
          yield* cli.expectExitCode(0);

          yield* cli.run(
            "add",
            "--yes",
            "--root",
            root,
            "--target",
            "server/:server-http-api",
          );
          yield* cli.expectExitCode(0);

          yield* cli.run(
            "add",
            "--yes",
            "--root",
            root,
            "--target",
            "client-foldkit/app:client-foldkit-http-api",
          );
          yield* cli.expectExitCode(0);

          yield* cli.withinProject("foldkit-test", function* (project) {
            yield* project.expectFileExists("apps/app/package.json");
            yield* project.expectFileExists("apps/app/src/main.ts");
            yield* project.expectFileExists("apps/app/src/features/rest.ts");
            yield* project.expectFileContaining(
              "apps/app/vite.config.ts",
              'fileURLToPath(new URL("./src", import.meta.url))',
            );
            yield* project.expectTypeCheckPasses();
          });
        }).pipe(Effect.provide(CLI.layer)),
      { timeout: 120_000 },
    );

    it.effect(
      "keeps the generated React RPC client open until the tick stream ends",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const fs = yield* FileSystem.FileSystem;
          const name = "rpc-tick-stream";

          const created = yield* cli.run(
            "create",
            name,
            "--root",
            cli.workdir,
            "--runtime",
            "bun",
            "--target",
            "client-react/web:client-react-http-rpc",
            "--yes",
            "--no-git",
          );

          assert.strictEqual(
            created.exitCode,
            0,
            created.stdout + created.stderr,
          );

          const fixture = yield* fs.readFileString(
            new URL("./fixtures/rpc-tick-stream.ts.txt", import.meta.url)
              .pathname,
          );

          yield* cli.withinProject(name, function* (project) {
            yield* project.writeFile("rpc-tick-stream.ts", fixture);
            yield* project.expectCommandSucceeds(
              "stream ticks",
              "bun",
              "rpc-tick-stream.ts",
            );
          });
        }).pipe(Effect.provide(NodeServices.layer)),
      { timeout: 120_000 },
    );
  });
});
