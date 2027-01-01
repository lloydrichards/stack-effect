import { NodeServices } from "@effect/platform-node";
import { assert, describe, layer } from "@effect/vitest";
import { EFFECT_VERSION } from "@repo/catalog-official/dependencies";
import { Effect, FileSystem, Schema } from "effect";
import { labsCatalogArgs } from "./fixtures/labs-source";
import { CLI } from "./harness";

const vitePlusDev =
  'vp run --filter "mcp-ui*..." --filter "!./" build && vp run --filter "*" --filter "!./" --parallel --no-cache dev';

/**
 * Acceptance tests for `stack-effect init`.
 *
 * Each test reads like a user story:
 * "When I init a project with --yes, then I expect it to build/lint/type-check."
 */
describe("init", () => {
  layer(CLI.layer)("layer", (it) => {
    it.effect(
      "installs a generated Foldkit project with npm",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const name = "foldkit-npm";
          yield* cli.run(
            "create",
            name,
            "--root",
            cli.workdir,
            "--target",
            "client-foldkit/web:client-foldkit-http-api",
            "--runtime",
            "node",
            "--package-manager",
            "npm",
            "--yes",
            "--no-git",
          );
          yield* cli.expectExitCode(0);
          yield* cli.withinProject(name, function* (project) {
            yield* project.expectCommandSucceeds(
              "Lint and type-check",
              "npm",
              "run",
              "check",
            );
          });
        }),
      { timeout: 120_000 },
    );

    it.effect(
      "uses an explicit app directory and falls back to the catalog default",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;

          for (const [target, directory] of [
            ["cloudflare-worker/api:cloudflare-worker-http", "api"],
            [
              "cloudflare-worker/:cloudflare-worker-http",
              "cloudflare-worker-api",
            ],
            [
              "cloudflare-worker/workers/api:cloudflare-worker-http",
              "workers/api",
            ],
            ["cli/app", "app"],
          ] as const) {
            const result = yield* cli.run(
              "create",
              `scaffold-${directory.replaceAll("/", "-")}`,
              ...labsCatalogArgs,
              "--target",
              target,
              "--root",
              cli.workdir,
              "--dry-run",
              "--show-files",
              "--no-git",
            );

            yield* cli.expectExitCode(0);
            assert.include(result.stdout, `apps/${directory}/package.json`);
            assert.include(result.stdout, target);
          }
        }),
    );

    it.effect("serves the named MCP UI from its connected server", () =>
      Effect.gen(function* () {
        const cli = yield* CLI;
        const namedServer = `'{"owner":{"kind":"mcp-ui","name":"dashboard"},"moduleId":"mcp-ui-connect","role":"server","target":{"kind":"server-mcp","name":"tools"}}'`;

        for (const [target, serverPath, bindings] of [
          ["mcp-ui/dashboard:mcp-ui-react", "apps/server-mcp", []],
          [
            "mcp-ui/dashboard:mcp-ui-react,mcp-ui-react-counter",
            "apps/tools",
            ["--bind-target", namedServer],
          ],
          [
            "mcp-ui/dashboard:mcp-ui-lit,mcp-ui-lit-counter",
            "apps/server-mcp",
            [],
          ],
          [
            "mcp-ui/dashboard:mcp-ui-foldkit,mcp-ui-foldkit-counter",
            "apps/server-mcp",
            [],
          ],
        ] as const) {
          yield* cli.run(
            "create",
            "dashboard-app",
            ...labsCatalogArgs,
            "--target",
            target,
            ...bindings,
            "--root",
            cli.workdir,
            "--dry-run",
            "--show-files",
            "--no-git",
            ">",
            "generated-preview.txt",
          );
          yield* cli.expectExitCode(0);
          yield* cli.expectFileContaining(
            "generated-preview.txt",
            `${serverPath}/src/apps/AppView.ts`,
          );
          yield* cli.expectFileContaining(
            "generated-preview.txt",
            '"mcp-ui-dashboard": "workspace:*"',
          );
          yield* cli.expectFileContaining(
            "generated-preview.txt",
            'appView("mcp-ui-dashboard")',
          );
        }
      }),
    );

    it.effect("serves every MCP UI from one shared server", () =>
      Effect.gen(function* () {
        const cli = yield* CLI;
        yield* cli.run(
          "create",
          "shared-app",
          ...labsCatalogArgs,
          "--target",
          "mcp-ui/dashboard:mcp-ui-react,mcp-ui-react-counter",
          "--target",
          "mcp-ui/reports:mcp-ui-lit",
          "--root",
          cli.workdir,
          "--dry-run",
          "--show-files",
          "--no-git",
          ">",
          "shared-preview.txt",
        );
        yield* cli.expectExitCode(0);

        // The preview wraps long lines, so check the server's page dependencies.
        for (const text of [
          '"mcp-ui-dashboard": "workspace:*"',
          '"mcp-ui-reports": "workspace:*"',
          'renderedBy("mcp-ui-dashboard")',
          // apps/server-mcp serves the pages, and no other app does.
          /^(?![\s\S]*apps\/(?!server-mcp\/)[\w-]+\/src\/apps\/AppView\.ts)[\s\S]*apps\/server-mcp\/src\/apps\/AppView\.ts/u,
        ])
          yield* cli.expectFileContaining("shared-preview.txt", text);
      }),
    );

    for (const monorepo of ["vite-plus", "turbo", "nx"]) {
      it.effect(
        `starts a shared MCP server from clean UI builds with ${monorepo}`,
        () =>
          Effect.gen(function* () {
            const cli = yield* CLI;
            const fs = yield* FileSystem.FileSystem;
            const name = `mcp-ui-${monorepo}`;
            yield* cli.run(
              "create",
              name,
              ...labsCatalogArgs,
              "--runtime",
              "bun",
              "--monorepo",
              monorepo,
              "--target",
              "mcp-ui/dashboard:mcp-ui-lit,mcp-ui-lit-counter",
              "--target",
              "mcp-ui/reports:mcp-ui-foldkit",
              "--root",
              cli.workdir,
              "--yes",
              "--no-git",
            );
            yield* cli.expectExitCode(0);

            const fixture = yield* fs.readFileString(
              new URL("./fixtures/mcp-ui-dev.ts.txt", import.meta.url).pathname,
            );

            yield* cli.withinProject(name, function* (project) {
              yield* project.expectFileNotExists(
                "apps/dashboard/dist/mcp-app.html",
              );
              yield* project.expectFileNotExists(
                "apps/reports/dist/mcp-app.html",
              );
              yield* project.writeFile("mcp-ui-dev.ts", fixture);

              const result = yield* project.exec(
                "bun",
                "mcp-ui-dev.ts",
                monorepo,
              );

              assert.equal(
                result.exitCode,
                0,
                `${result.stdout.slice(-1500)}\n${result.stderr.slice(-1500)}`,
              );
            });
          }).pipe(Effect.provide(NodeServices.layer)),
      );
    }

    it.effect("serves each Counter UI from its own server", () =>
      Effect.gen(function* () {
        const cli = yield* CLI;
        const secondServer = `'{"owner":{"kind":"mcp-ui","name":"reports"},"moduleId":"mcp-ui-connect","role":"server","target":{"kind":"server-mcp","name":"server-mcp-2"}}'`;
        yield* cli.run(
          "create",
          "counters-app",
          ...labsCatalogArgs,
          "--target",
          "mcp-ui/dashboard:mcp-ui-react,mcp-ui-react-counter",
          "--target",
          "mcp-ui/reports:mcp-ui-react,mcp-ui-react-counter",
          "--bind-target",
          secondServer,
          "--root",
          cli.workdir,
          "--dry-run",
          "--show-files",
          "--no-git",
          ">",
          "counters-preview.txt",
        );
        yield* cli.expectExitCode(0);

        for (const [server, page] of [
          ["server-mcp", "mcp-ui-dashboard"],
          ["server-mcp-2", "mcp-ui-reports"],
        ] as const)
          // The page name must appear before the preview reaches the next apps file.
          yield* cli.expectFileContaining(
            "counters-preview.txt",
            new RegExp(
              `apps/${server}/src/apps/CounterApp\\.ts(?:(?!/src/apps/)[\\s\\S])*renderedBy\\("${page}"\\)`,
              "u",
            ),
          );
      }),
    );

    it.effect("rejects a Counter tool with no connected MCP UI", () =>
      Effect.gen(function* () {
        const cli = yield* CLI;
        yield* cli.run(
          "create",
          "counter-without-ui",
          ...labsCatalogArgs,
          "--target",
          "server-mcp/:server-mcp-counter-app",
          "--root",
          cli.workdir,
          "--dry-run",
          "--show-files",
          "--no-git",
        );
        yield* cli.expectExitCode(1);
        yield* cli.expectErrorContaining(
          "needs at least one connected mcp-ui target",
        );
      }),
    );

    it.effect(
      "rejects a view binding because the server takes every connected MCP UI",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const otherView = `'{"owner":{"kind":"server-mcp","name":""},"moduleId":"server-mcp-app-view","role":"view","target":{"kind":"mcp-ui","name":"other"}}'`;
          yield* cli.run(
            "create",
            "mismatched-view",
            ...labsCatalogArgs,
            "--target",
            "mcp-ui/dashboard:mcp-ui-react",
            "--bind-target",
            otherView,
            "--root",
            cli.workdir,
            "--dry-run",
            "--show-files",
            "--no-git",
          );
          yield* cli.expectExitCode(1);
          yield* cli.expectErrorContaining(
            "Invalid or duplicate target binding for server-mcp/#server-mcp-app-view/view",
          );
        }),
    );

    it.effect(
      "creates a project that passes checks with the default Vite+ toolchain",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;

          yield* cli.run("init", "my-app", "--yes", "--root", cli.workdir);

          yield* cli.expectExitCode(0);
          yield* cli.expectFileExists("my-app/package.json");
          yield* cli.expectFileExists("my-app/tsconfig.json");
          yield* cli.expectJsonFile("my-app/package.json", "name", "my-app");
          yield* cli.expectJsonFile(
            "my-app/stack.effect.json",
            "typescript",
            "7",
          );
          yield* cli.expectJsonFile(
            "my-app/package.json",
            "scripts.prepare",
            "effect-tsgo patch --oxlint",
          );
          yield* cli.expectJsonFile(
            "my-app/package.json",
            "devDependencies.typescript",
            "7.0.2",
          );
          yield* cli.expectJsonFile(
            "my-app/package.json",
            "devDependencies.@effect/tsgo",
            "0.81.1",
          );
          yield* cli.expectJsonFile(
            "my-app/tsconfig.json",
            "$schema",
            "./node_modules/@effect/tsgo/schema.json",
          );
          yield* cli.expectJsonFile(
            "my-app/packages/config-typescript/base.json",
            "$schema",
            "../../node_modules/@effect/tsgo/schema.json",
          );
          yield* cli.expectFileContaining(
            "my-app/.vscode/settings.json",
            '"js/ts.experimental.useTsgo": true',
          );

          yield* cli.expectJsonFile(
            "my-app/tsconfig.json",
            "extends",
            "./packages/config-typescript/base.json",
          );
          yield* cli.expectJsonFile(
            "my-app/packages/config-typescript/base.json",
            "compilerOptions.plugins.0.name",
            "@effect/language-service",
          );

          yield* cli.expectFileNotExists("my-app/turbo.json");
          yield* cli.expectFileNotExists("my-app/biome.jsonc");
          yield* cli.expectFileExists("my-app/vite.config.ts");
          yield* cli.expectFileExists("my-app/.oxfmtrc.jsonc");
          yield* cli.expectJsonFile(
            "my-app/package.json",
            "scripts.build",
            "vp run -r build",
          );
          yield* cli.expectJsonFile(
            "my-app/package.json",
            "scripts.dev",
            vitePlusDev,
          );
          yield* cli.expectJsonFile(
            "my-app/package.json",
            "scripts.type-check",
            "vp run -r type-check",
          );
          yield* cli.expectJsonFile(
            "my-app/package.json",
            "scripts.test",
            "vp run -r test",
          );
          yield* cli.expectJsonFile(
            "my-app/package.json",
            "scripts.clean",
            'vp cache clean && vp run --no-cache --filter "./apps/**" --filter "./packages/**" clean && git clean -xdf node_modules .cache dist tsconfig.tsbuildinfo',
          );
          yield* cli.expectFileContaining(
            "my-app/package.json",
            /"vite-plus"\s*:/,
          );
          yield* cli.expectFileContaining(
            "my-app/.gitignore",
            /node_modules\/\.vite\/task-cache/,
          );
          yield* cli.expectFileContaining(
            "my-app/package.json",
            /"type-check": "vp run -r type-check"[\s\S]*"build": "vp run -r build"[\s\S]*"dev":[^\n]+[\s\S]*"clean": "vp cache clean[^\n]+"[\s\S]*"format":[\s\S]*"lint":[\s\S]*"test": "vp run -r test"/,
          );

          yield* cli.withinProject("my-app", function* (project) {
            yield* project.expectLintPasses();
            yield* project.expectFormatPasses();
            yield* project.expectTypeCheckPasses();
          });
        }),
      { timeout: 120_000 },
    );

    it.effect(
      "records an explicit TypeScript 6 override",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;

          yield* cli.run(
            "init",
            "typescript-6-app",
            "--yes",
            "--typescript",
            "6",
            "--root",
            cli.workdir,
          );

          yield* cli.expectExitCode(0);
          yield* cli.expectJsonFile(
            "typescript-6-app/stack.effect.json",
            "typescript",
            "6",
          );
          yield* cli.expectJsonFile(
            "typescript-6-app/package.json",
            "scripts.prepare",
            "effect-language-service patch",
          );
          yield* cli.expectJsonFile(
            "typescript-6-app/package.json",
            "devDependencies.typescript",
            "6.0.3",
          );
          yield* cli.expectJsonFile(
            "typescript-6-app/package.json",
            "devDependencies.@effect/language-service",
            "^0.87.5",
          );
          yield* cli.expectJsonFile(
            "typescript-6-app/tsconfig.json",
            "$schema",
            "./node_modules/@effect/language-service/schema.json",
          );
          yield* cli.expectJsonFile(
            "typescript-6-app/packages/config-typescript/base.json",
            "$schema",
            "../../node_modules/@effect/language-service/schema.json",
          );
        }),
      { timeout: 60_000 },
    );

    it.effect(
      "refuses to re-initialize a project under --yes",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;

          const init = cli.run(
            "init",
            "reinit-app",
            "--yes",
            "--no-git",
            "--root",
            cli.workdir,
          );

          yield* init;
          yield* cli.expectExitCode(0);

          yield* init;
          yield* cli.expectExitCode(1);
          yield* cli.expectErrorContaining("already initialized in");
          yield* cli.expectErrorContaining(
            "re-run without --yes to re-initialize",
          );
        }),
      { timeout: 120_000 },
    );

    it.effect(
      "should remain valid and idempotent when an Oxfmt workspace is generated",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;

          yield* cli.run(
            "create",
            "oxfmt-app",
            "--target",
            "package/domain:domain-api-contracts",
            "--yes",
            "--format",
            "oxfmt",
            "--root",
            cli.workdir,
          );
          yield* cli.expectExitCode(0);
          yield* cli.expectFileExists("oxfmt-app/.oxfmtrc.jsonc");
          yield* cli.expectFileExists("oxfmt-app/.vscode/settings.json");
          yield* cli.expectFileExists("oxfmt-app/.vscode/extensions.json");
          yield* cli.expectFileNotExists("oxfmt-app/dprint.json");
          yield* cli.expectFileNotExists("oxfmt-app/biome.jsonc");

          yield* cli.withinProject("oxfmt-app", function* (project) {
            yield* project.expectInstallSucceeds();
            yield* project.expectFormatPasses();
            yield* project.expectLintPasses();
            yield* project.expectTypeCheckPasses();
            yield* project.expectCommandSucceeds(
              "Tests",
              "bun",
              "run",
              "test",
              "--",
              "--",
              "--passWithNoTests",
            );
            yield* project.expectBuildSucceeds();

            yield* project.writeFile("generated/invalid.ts", "const =\n");
            yield* project.expectCommandSucceeds(
              "First format",
              "bun",
              "run",
              "format",
            );
            yield* project.expectCommandSucceeds(
              "Stage first format",
              "git",
              "add",
              "-A",
            );
            yield* project.expectCommandSucceeds(
              "Second format",
              "bun",
              "run",
              "format",
            );
            yield* project.expectCommandSucceeds(
              "Idempotency diff",
              "git",
              "diff",
              "--exit-code",
            );
            yield* project.expectFormatPasses();
            yield* project.expectFileContaining(
              "generated/invalid.ts",
              "const =\n",
            );
          });
        }),
      { timeout: 120_000 },
    );

    it.effect(
      "should refuse to reset a default workspace path that is a file",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const file = "workspace/catalog-built";

          yield* cli.withinProject(".", function* (project) {
            yield* project.writeFile(file, "keep this file");
            yield* cli.run("catalog", "workspace", "reset");
            yield* cli.expectExitCode(1);
            yield* cli.expectErrorContaining("Refusing to reset");
            yield* project.expectFileContaining(file, "keep this file");
          });
        }),
    );

    it.effect(
      "should select Oxfmt when the catalog workspace is reset",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;

          yield* cli.run(
            "catalog",
            "workspace",
            "reset",
            "--format",
            "oxfmt",
            "--root",
            `${cli.workdir}/catalog-oxfmt`,
          );
          yield* cli.expectExitCode(0);
          yield* cli.expectFileExists("catalog-oxfmt/.oxfmtrc.jsonc");
          yield* cli.expectFileNotExists("catalog-oxfmt/dprint.json");
          yield* cli.expectJsonFile(
            "catalog-oxfmt/package.json",
            "scripts.format",
            "oxfmt",
          );
          yield* cli.expectJsonFile(
            "catalog-oxfmt/package.json",
            "devDependencies.oxfmt",
            "^0.78.0",
          );
          yield* cli.expectFileContaining(
            "catalog-oxfmt/.catalog-build-manifest.json",
            '"moduleId": "workspace-quality-oxfmt"',
          );
        }),
      { timeout: 120_000 },
    );

    it.effect(
      "should create, type-check, test, and build a TypeScript 7 Bun workspace with Nx",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;

          yield* cli.run(
            "create",
            "nx-bun-app",
            "--target",
            "client-react/sdk/web:client-react-http-api",
            "--target",
            "server/:server-http-api",
            "--yes",
            "--no-git",
            "--monorepo",
            "nx",
            "--typescript",
            "7",
            "--root",
            cli.workdir,
          );
          yield* cli.expectExitCode(0);

          yield* cli.expectFileExists("nx-bun-app/nx.json");
          yield* cli.expectFileExists("nx-bun-app/scripts/hash-env.mjs");
          yield* cli.expectFileNotExists("nx-bun-app/turbo.json");
          yield* cli.expectFileNotExists("nx-bun-app/vite.config.ts");
          yield* cli.expectJsonFile(
            "nx-bun-app/package.json",
            "devDependencies.nx",
            "24.0.6",
          );
          yield* cli.expectJsonFile(
            "nx-bun-app/package.json",
            "devDependencies.typescript",
            "7.0.2",
          );
          yield* cli.expectJsonFile(
            "nx-bun-app/package.json",
            "devDependencies.@effect/tsgo",
            "0.81.1",
          );
          yield* cli.expectJsonFile(
            "nx-bun-app/package.json",
            "scripts.prepare",
            "effect-tsgo patch --oxlint",
          );
          yield* cli.expectJsonFile(
            "nx-bun-app/package.json",
            "scripts.build",
            "nx run-many -t build",
          );
          yield* cli.expectJsonFile(
            "nx-bun-app/package.json",
            "scripts.dev",
            "nx run-many -t dev",
          );
          yield* cli.expectJsonFile(
            "nx-bun-app/package.json",
            "scripts.type-check",
            "nx run-many -t type-check",
          );
          yield* cli.expectJsonFile(
            "nx-bun-app/package.json",
            "scripts.test",
            "nx run-many -t test",
          );
          yield* cli.expectJsonFile(
            "nx-bun-app/package.json",
            "scripts.clean",
            "nx reset && nx run-many -t clean && git clean -xdf node_modules .cache .nx/cache .nx/workspace-data dist tsconfig.tsbuildinfo",
          );
          yield* cli.expectJsonFile(
            "nx-bun-app/nx.json",
            "pluginsConfig.@nx/js.analyzeLockfile",
            false,
          );
          yield* cli.expectJsonFile(
            "nx-bun-app/nx.json",
            "pluginsConfig.@nx/js.analyzeSourceFiles",
            false,
          );
          yield* cli.expectFileContaining(
            "nx-bun-app/.gitignore",
            ".nx/workspace-data",
          );
          yield* cli.expectFileContaining(
            "nx-bun-app/package.json",
            /^(?![\s\S]*"turbo"\s*:)(?![\s\S]*"nx"\s*:\s*\{)[\s\S]*$/,
          );
          yield* cli.expectFileContaining(
            "nx-bun-app/nx.json",
            '"{workspaceRoot}/bun.lock"',
          );

          yield* cli.withinProject("nx-bun-app", function* (project) {
            const discovered = yield* project.exec(
              "bunx",
              "nx",
              "show",
              "projects",
            );

            assert.strictEqual(
              discovered.exitCode,
              0,
              `${discovered.stdout}\n${discovered.stderr}`,
            );
            assert.match(discovered.stdout, /client-react-sdk-web/);
            assert.match(discovered.stdout, /server-api/);
            assert.isFalse(/nx-bun-app/.test(discovered.stdout));

            yield* project.expectTypeCheckPasses();
            yield* project.expectBuildSucceeds();
            yield* project.expectTestsPasses();

            const cached = yield* project.exec(
              "bun",
              "run",
              "build",
              "--output-style=static",
            );

            assert.strictEqual(cached.exitCode, 0);
            assert.match(cached.stdout, /read the output from the cache/i);

            yield* project.writeFile(
              "apps/sdk/web/.env.local",
              "NX_GAUNTLET_SECRET=must-not-appear-in-nx-output\n",
            );
            const digest = yield* project.exec("node", "scripts/hash-env.mjs");
            assert.strictEqual(digest.exitCode, 0);
            assert.match(digest.stdout, /^[a-f0-9]{64}$/);
            assert.strictEqual(digest.stderr, "");

            const invalidated = yield* project.exec(
              "bun",
              "run",
              "build",
              "--output-style=static",
            );

            const invalidatedOutput = `${invalidated.stdout}\n${invalidated.stderr}`;
            assert.strictEqual(invalidated.exitCode, 0);
            assert.isFalse(
              /read the output from the cache/i.test(invalidatedOutput),
            );
            assert.isFalse(
              /must-not-appear-in-nx-output/.test(invalidatedOutput),
            );

            const projectEnvCached = yield* project.exec(
              "bun",
              "run",
              "build",
              "--output-style=static",
            );

            assert.match(
              projectEnvCached.stdout,
              /read the output from the cache/i,
            );
            yield* project.writeFile(
              ".env",
              "NX_ROOT_GAUNTLET_SECRET=also-must-not-appear\n",
            );

            const rootEnvInvalidated = yield* project.exec(
              "bun",
              "run",
              "build",
            );

            const rootEnvOutput = `${rootEnvInvalidated.stdout}\n${rootEnvInvalidated.stderr}`;
            assert.strictEqual(rootEnvInvalidated.exitCode, 0);
            assert.isFalse(
              /read the output from the cache/i.test(rootEnvOutput),
            );
            assert.isFalse(/also-must-not-appear/.test(rootEnvOutput));
            const before = yield* project.exec("node", "scripts/hash-env.mjs");
            yield* project.writeFile(
              "apps/sdk/web/templates/package.json",
              "{}",
            );
            yield* project.writeFile("apps/sdk/web/templates/.env", "IGNORED");
            const after = yield* project.exec("node", "scripts/hash-env.mjs");
            assert.strictEqual(after.exitCode, 0);
            assert.strictEqual(after.stdout, before.stdout);

            const linked = yield* project.exec(
              "ln",
              "-s",
              "../missing-group",
              "apps/group-link",
            );

            assert.strictEqual(linked.exitCode, 0);

            const rejected = yield* project.exec(
              "node",
              "scripts/hash-env.mjs",
            );

            assert.notStrictEqual(rejected.exitCode, 0);
            assert.include(
              rejected.stderr,
              "Symbolic workspace grouping directory is unsupported",
            );
          });
        }),
      { timeout: 180_000 },
    );

    it.effect(
      "should create, discover, type-check, and build a TypeScript 7 Node and npm workspace with Nx",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;

          yield* cli.run(
            "create",
            "nx-npm-app",
            ...labsCatalogArgs,
            "--target",
            "client-react/:client-react-web-worker",
            "--yes",
            "--no-git",
            "--runtime",
            "node",
            "--package-manager",
            "npm",
            "--monorepo",
            "nx",
            "--typescript",
            "7",
            "--root",
            cli.workdir,
          );
          yield* cli.expectExitCode(0);
          yield* cli.expectFileContaining(
            "nx-npm-app/nx.json",
            /^(?![\s\S]*analyzeLockfile)[\s\S]*$/,
          );
          yield* cli.expectJsonFile(
            "nx-npm-app/nx.json",
            "pluginsConfig.@nx/js.analyzeSourceFiles",
            false,
          );

          yield* cli.withinProject("nx-npm-app", function* (project) {
            const web = "apps/client";
            yield* project.expectFileContaining(
              `${web}/src/app.tsx`,
              "<ImportValidationCard />",
            );
            yield* project.expectFileContaining(
              `${web}/src/lib/import-validation-worker.ts`,
              "RpcClient.layerProtocolWorker",
            );
            yield* project.expectFileContaining(
              `${web}/src/workers/import-validation/domain.ts`,
              'Rpc.make("validate"',
            );
            yield* project.expectFileContaining(
              `${web}/src/workers/import-validation/import-validation.worker.ts`,
              'Schedule.spaced("250 millis")',
            );
            yield* project.expectFileContaining(
              `${web}/package.json`,
              `"@effect/platform-browser": "${EFFECT_VERSION}"`,
            );
            yield* project.expectFileNotExists("apps/server-api/package.json");
            yield* project.expectFileNotExists("packages/domain/package.json");

            const discovered = yield* project.exec(
              "npm",
              "exec",
              "--",
              "nx",
              "show",
              "projects",
              "--json",
            );

            assert.strictEqual(discovered.exitCode, 0);

            const projects = yield* Schema.decodeEffect(
              Schema.fromJsonString(Schema.Array(Schema.String)),
            )(discovered.stdout).pipe(Effect.orDie);

            assert.include(projects, "client-react");
            assert.notInclude(projects, "nx-npm-app");
            yield* project.expectCommandSucceeds(
              "Lint and type-check",
              "npm",
              "run",
              "check",
            );
            yield* project.expectBuildSucceeds("npm");
          });
        }),
      { timeout: 180_000 },
    );

    it.effect(
      "should install and discover projects with Nx in a Node and pnpm workspace",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;

          yield* cli.run(
            "create",
            "nx-pnpm-app",
            "--target",
            "package/domain:domain-api-contracts",
            "--yes",
            "--no-git",
            "--runtime",
            "node",
            "--package-manager",
            "pnpm",
            "--monorepo",
            "nx",
            "--typescript",
            "6",
            "--root",
            cli.workdir,
          );
          yield* cli.expectExitCode(0);
          yield* cli.expectFileContaining(
            "nx-pnpm-app/pnpm-workspace.yaml",
            /allowBuilds:[\s\S]*nx: true/,
          );
          yield* cli.expectFileContaining(
            "nx-pnpm-app/nx.json",
            /^(?![\s\S]*analyzeLockfile)[\s\S]*$/,
          );

          yield* cli.withinProject("nx-pnpm-app", function* (project) {
            const discovered = yield* project.exec(
              "pnpm",
              "exec",
              "nx",
              "show",
              "projects",
            );

            assert.strictEqual(discovered.exitCode, 0);
            assert.match(discovered.stdout, /@repo\/domain/);
            assert.isFalse(/nx-pnpm-app/.test(discovered.stdout));
            yield* project.expectTypeCheckPasses("pnpm");
            yield* project.expectBuildSucceeds("pnpm");
          });
        }),
      { timeout: 180_000 },
    );

    it.effect(
      "should generate only Vite+ orchestration when Vite+ is selected",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;

          yield* cli.run(
            "create",
            "vite-plus-app",
            "--target",
            "package/domain:domain-api-contracts",
            "--yes",
            "--no-git",
            "--monorepo",
            "vite-plus",
            "--root",
            cli.workdir,
          );
          yield* cli.expectExitCode(0);

          yield* cli.expectFileExists("vite-plus-app/vite.config.ts");
          yield* cli.expectFileContaining(
            "vite-plus-app/vite.config.ts",
            /cache:\s*\{\s*scripts: true,\s*tasks: true,/,
          );
          yield* cli.expectJsonFile(
            "vite-plus-app/package.json",
            "devDependencies.vite-plus",
            "1.12.0",
          );
          yield* cli.expectJsonFile(
            "vite-plus-app/package.json",
            "scripts.build",
            "vp run -r build",
          );
          yield* cli.expectJsonFile(
            "vite-plus-app/package.json",
            "scripts.dev",
            vitePlusDev,
          );
          yield* cli.expectJsonFile(
            "vite-plus-app/package.json",
            "scripts.type-check",
            "vp run -r type-check",
          );
          yield* cli.expectJsonFile(
            "vite-plus-app/package.json",
            "scripts.test",
            "vp run -r test",
          );
          yield* cli.expectJsonFile(
            "vite-plus-app/package.json",
            "scripts.clean",
            'vp cache clean && vp run --no-cache --filter "./apps/**" --filter "./packages/**" clean && git clean -xdf node_modules .cache dist tsconfig.tsbuildinfo',
          );
          yield* cli.expectFileContaining(
            "vite-plus-app/.gitignore",
            "node_modules/.vite/task-cache",
          );
          yield* cli.expectFileNotExists("vite-plus-app/turbo.json");
          yield* cli.expectFileContaining(
            "vite-plus-app/package.json",
            /^(?![\s\S]*"turbo"\s*:)[\s\S]*$/,
          );
        }),
      { timeout: 30_000 },
    );

    it.effect(
      "exits 130 when the name prompt is interrupted",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;

          yield* cli.run("init", "--root", cli.workdir);

          yield* cli.expectExitCode(130);
          yield* cli.expectOutputContaining("Interrupted.");
        }),
      { timeout: 15_000 },
    );

    it.effect(
      "dry-run does not write files",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;

          yield* cli.run(
            "init",
            "ghost-app",
            "--yes",
            "--dry-run",
            "--root",
            cli.workdir,
          );

          yield* cli.expectExitCode(0);
          yield* cli.expectFileNotExists("ghost-app/package.json");
        }),
      { timeout: 15_000 },
    );

    it.effect(
      "init --yes --runtime node does not prompt (issue #66)",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;

          yield* cli.run(
            "init",
            "node-app",
            "--yes",
            "--runtime",
            "node",
            "--root",
            cli.workdir,
          );

          yield* cli.expectExitCode(0);
          yield* cli.expectFileExists("node-app/package.json");
        }),
      { timeout: 30_000 },
    );

    it.effect(
      "init --yes initializes a git repository by default",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;

          yield* cli.run("init", "git-app", "--yes", "--root", cli.workdir);

          yield* cli.expectExitCode(0);
          yield* cli.expectFileExists("git-app/.git/HEAD");
          yield* cli.expectFileContaining(
            "git-app/.git/HEAD",
            "refs/heads/main",
          );
        }),
      { timeout: 60_000 },
    );

    it.effect(
      "init --yes --no-git skips git initialization",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;

          yield* cli.run(
            "init",
            "nogit-app",
            "--yes",
            "--no-git",
            "--root",
            cli.workdir,
          );

          yield* cli.expectExitCode(0);
          yield* cli.expectFileExists("nogit-app/package.json");
          yield* cli.expectFileNotExists("nogit-app/.git");
        }),
      { timeout: 30_000 },
    );
  });
});
