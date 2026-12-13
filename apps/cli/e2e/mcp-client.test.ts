import { NodeServices } from "@effect/platform-node";
import { assert, describe, layer } from "@effect/vitest";
import { EFFECT_VERSION } from "@repo/catalog-official/dependencies";
import { Effect, FileSystem } from "effect";
import { CLI } from "./harness";

const readFixture = Effect.fnUntraced(function* (name: string) {
  const fs = yield* FileSystem.FileSystem;

  return yield* fs.readFileString(
    new URL(`./fixtures/${name}`, import.meta.url).pathname,
  );
}, Effect.provide(NodeServices.layer));

describe("MCP Tool Publishing", () => {
  layer(CLI.layer)("generated MCP server", (it) => {
    it.effect(
      "records tool results and chat preparation outcomes with telemetry enabled",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const name = "mcp-telemetry";

          const created = yield* cli.run(
            "create",
            name,
            "--root",
            cli.workdir,
            "--runtime",
            "bun",
            "--target",
            "server-mcp/mcp:mcp-workshop-tools,mcp-skill-workshop-checklist",
            "--target",
            "server/chat:server-chat-mcp-tools,server-chat-mcp-resources,server-chat-mcp-prompts,server-chat-mcp-telemetry",
            "--target",
            "cli/:cli-chat-mcp-tools,cli-chat-mcp-resources,cli-chat-mcp-prompts,cli-chat-mcp-telemetry",
            "--telemetry",
            "metrics",
            "--telemetry",
            "traces",
            "--telemetry",
            "logs",
            "--yes",
            "--no-git",
          );

          assert.equal(created.exitCode, 0, created.stdout + created.stderr);

          const fixture = yield* readFixture("mcp-telemetry.ts.txt");

          yield* cli.withinProject(name, function* (project) {
            yield* project.expectTypeCheckPasses();
            yield* project.expectFileContaining(
              "apps/cli-app/src/mcp/McpPreparation.ts",
              "@repo/observability/Mcp",
            );
            yield* project.expectFileExists(
              "packages/observability/src/Mcp.ts",
            );
            yield* project.writeFile("mcp-telemetry.ts", fixture);
            yield* project.expectCommandSucceeds(
              "observe generated MCP server and chat operations",
              "bun",
              "mcp-telemetry.ts",
            );
          });
        }),
      { timeout: 120_000 },
    );

    it.effect(
      "adds Workshop Tools to an existing MCP server on Effect 4.2",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const fs = yield* FileSystem.FileSystem;
          const name = "mcp-tool-publishing-upgrade";

          yield* cli.run(
            "create",
            name,
            "--root",
            cli.workdir,
            "--target",
            "server-mcp/remote:mcp-tools",
            "--yes",
            "--no-git",
          );
          yield* cli.expectExitCode(0);

          const root = `${cli.workdir}/${name}`;
          const manifest = `${root}/apps/remote/package.json`;
          const readme = `${root}/apps/remote/README.md`;

          const current = yield* fs.readFileString(manifest);
          const originalReadme = yield* fs.readFileString(readme);

          const legacy = current.replaceAll(`"${EFFECT_VERSION}"`, '"4.1.7"');
          assert.notEqual(legacy, current);
          yield* fs.writeFileString(manifest, legacy);

          const add = [
            "add",
            "--root",
            root,
            "--target",
            "server-mcp/remote:mcp-workshop-tools",
            "--yes",
          ];

          const preview = yield* cli.run(...add, "--dry-run");

          assert.equal(preview.exitCode, 0, preview.stderr);
          assert.include(
            preview.stdout,
            "dependency conflict: dependencies.effect",
          );

          const blocked = yield* cli.run(...add);

          assert.equal(blocked.exitCode, 1, blocked.stderr);
          assert.include(
            blocked.stderr,
            `effect (declared "4.1.7", requires "${EFFECT_VERSION}")`,
          );
          assert.equal(yield* fs.readFileString(manifest), legacy);
          yield* cli.withinProject(name, function* (project) {
            yield* project.expectFileNotExists(".docs/development/mcp.md");
            yield* project.expectFileNotExists(
              "apps/remote/src/clients/WorkshopSchedule.ts",
            );
            yield* project.expectFileNotExists(
              "apps/remote/src/tools/WorkshopTools.ts",
            );
          });

          yield* fs.writeFileString(manifest, current);
          const legacyGuide = `${root}/apps/remote/MCP.tools.md`;
          const workshopNote = "# Our workshop\n\nUse the private handout.\n";
          yield* fs.writeFileString(legacyGuide, workshopNote);

          const added = yield* cli.run(...add);

          assert.equal(added.exitCode, 0, added.stderr);
          assert.equal(yield* fs.readFileString(readme), originalReadme);
          assert.equal(yield* fs.readFileString(legacyGuide), workshopNote);
          yield* cli.withinProject(name, function* (project) {
            yield* project.expectFileContaining(
              ".docs/README.md",
              "development/mcp.md",
            );
            yield* project.expectFileContaining(
              ".docs/development/mcp.md",
              "workshop:schedule",
            );
            yield* project.expectFileContaining(
              "apps/remote/src/index.ts",
              "./tools/WorkshopTools",
            );
            yield* project.expectTypeCheckPasses();
          });
        }).pipe(Effect.provide(NodeServices.layer)),
      { timeout: 120_000 },
    );

    it.effect(
      "publishes native results and errors, resumes elicitation, and limits legacy sessions",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;

          const created = yield* cli.run(
            "create",
            "mcp-tool-publishing",
            "--root",
            cli.workdir,
            "--target",
            "server-mcp/remote:mcp-tools,mcp-toolkit-math,mcp-toolkit-datetime,mcp-workshop-tools",
            "--yes",
            "--no-git",
          );

          assert.strictEqual(
            created.exitCode,
            0,
            created.stdout + created.stderr,
          );
          const probe = yield* readFixture("mcp-tool-publishing.ts.txt");

          yield* cli.withinProject("mcp-tool-publishing", function* (project) {
            yield* project.expectTypeCheckPasses();
            yield* project.expectFileContaining(
              "apps/remote/README.md",
              "../../.docs/development/mcp.md)",
            );
            yield* project.expectFileContaining(
              ".docs/development/mcp.md",
              "McpServer.toolSource",
            );

            const added = yield* cli.run(
              "add",
              "--root",
              project.dir,
              "--target",
              "server-mcp/remote:mcp-tools,mcp-workshop-tools",
              "--yes",
            );

            assert.strictEqual(added.exitCode, 0, added.stdout + added.stderr);
            yield* project.expectFileContaining(
              "apps/remote/src/index.ts",
              "McpServer.toolkit(MathToolkit)",
            );
            yield* project.writeFile(
              "apps/remote/mcp-tool-publishing.ts",
              probe,
            );

            const checked = yield* project.exec(
              "bun",
              "apps/remote/mcp-tool-publishing.ts",
            );

            assert.strictEqual(
              checked.exitCode,
              0,
              checked.stdout + checked.stderr,
            );
            assert.include(checked.stdout, "MCP Tool Publishing passed");
          });
        }),
      { timeout: 120_000 },
    );
  });
});

describe("MCP chat extensions", () => {
  layer(CLI.layer)("generated server and CLI", (it) => {
    it.effect(
      "adds the MCP Client parent without adding capability implementations",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;

          const created = yield* cli.run(
            "create",
            "mcp-client-only",
            "--root",
            cli.workdir,
            "--target",
            "cli/:cli-command-chat-ask,cli-chat-mcp",
            "--target",
            "server/:server-chat-mcp",
            "--yes",
            "--no-git",
          );

          assert.strictEqual(
            created.exitCode,
            0,
            created.stdout + created.stderr,
          );
          yield* cli.withinProject("mcp-client-only", function* (project) {
            yield* project.expectFileContaining(
              ".docs/development/mcp.md",
              "MCP_SERVER_URL",
            );

            for (const capability of [
              "MCP_RESOURCE_URIS",
              "--list-prompts",
              "mcp__",
            ]) {
              yield* project.expectFileNotContaining(
                ".docs/development/mcp.md",
                capability,
              );
            }

            for (const app of ["cli-app", "server-api"]) {
              const mcp = `apps/${app}/src/mcp`;
              yield* project.expectFileContaining(
                `${mcp}/McpClient.ts`,
                `name: "${app}"`,
              );

              for (const capability of ["Tools", "Resources", "Prompts"]) {
                yield* project.expectFileNotExists(
                  `${mcp}/Mcp${capability}.ts`,
                );
              }
            }

            yield* project.expectTypeCheckPasses();
          });
        }),
      { timeout: 120_000 },
    );

    for (const capability of ["tools", "resources", "prompts"]) {
      it.effect(
        `runs ${capability} alone in both apps without unrelated MCP configuration`,
        () =>
          Effect.gen(function* () {
            const cli = yield* CLI;
            const projectName = `mcp-${capability}-only`;

            const created = yield* cli.run(
              "create",
              projectName,
              "--root",
              cli.workdir,
              "--target",
              `cli/:cli-command-chat-ask,cli-chat-mcp-${capability}`,
              "--target",
              `server/:server-chat-mcp-${capability}`,
              "--yes",
              "--no-git",
            );

            assert.strictEqual(
              created.exitCode,
              0,
              created.stdout + created.stderr,
            );
            const model = yield* readFixture("mcp-model.ts.txt");
            const scenarios = yield* readFixture("mcp-scenarios.ts.txt");
            const toolTypes = yield* readFixture("chat-toolkit-types.ts.txt");
            yield* cli.withinProject(projectName, function* (project) {
              const guide = ".docs/development/mcp.md";

              for (const [feature, example] of [
                ["tools", "mcp__calculate"],
                ["resources", "MCP_RESOURCE_URIS"],
                ["prompts", "--list-prompts"],
                ["prompts", "/chat-prompts-rpc"],
              ] as const) {
                if (feature === capability)
                  yield* project.expectFileContaining(guide, example);
                else yield* project.expectFileNotContaining(guide, example);
              }

              for (const app of ["cli-app", "server-api"]) {
                const mcp = `apps/${app}/src/mcp`;

                for (const option of [
                  "tools",
                  "resources",
                  "prompts",
                ] as const) {
                  const name = {
                    tools: "McpTools",
                    resources: "McpResources",
                    prompts: "McpPrompts",
                  }[option];

                  if (option !== capability)
                    yield* project.expectFileNotExists(`${mcp}/${name}.ts`);
                }
              }

              if (capability === "tools")
                yield* project.writeFile(
                  "apps/cli-app/src/mcp/McpTools.typecheck.ts",
                  toolTypes,
                );
              yield* project.expectTypeCheckPasses();
              yield* project.writeFile(
                "packages/ai/src/LanguageModel.ts",
                model,
              );
              yield* project.writeFile(
                "apps/cli-app/mcp-scenarios.ts",
                scenarios,
              );

              const result = yield* project.exec(
                "bun",
                "apps/cli-app/mcp-scenarios.ts",
                capability,
              );

              assert.strictEqual(
                result.exitCode,
                0,
                result.stdout + result.stderr,
              );
              assert.include(
                result.stdout,
                `MCP isolated ${capability} passed`,
              );
            });
          }),
        { timeout: 120_000 },
      );
    }

    it.effect(
      "produces the same prompt composition when added incrementally and repeatedly",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const base = "cli-command-chat-ask,cli-command-chat-terminal";
          const feature = "cli-chat-mcp-prompts,cli-chat-mcp-resources";

          for (const [name, modules] of [
            ["mcp-incremental", base],
            ["mcp-fresh", `${base},${feature}`],
          ] as const) {
            const result = yield* cli.run(
              "create",
              name,
              "--root",
              cli.workdir,
              "--target",
              `cli/:${modules}`,
              "--yes",
              "--no-git",
            );

            assert.strictEqual(
              result.exitCode,
              0,
              result.stdout + result.stderr,
            );
          }

          for (const _attempt of [1, 2]) {
            const result = yield* cli.run(
              "add",
              "--root",
              `${cli.workdir}/mcp-incremental`,
              "--target",
              `cli/:${feature}`,
              "--yes",
            );

            assert.strictEqual(
              result.exitCode,
              0,
              result.stdout + result.stderr,
            );
          }

          const fs = yield* FileSystem.FileSystem;

          for (const path of [
            ".docs/development/mcp.md",
            "apps/cli-app/src/commands/ask.ts",
            "apps/cli-app/src/commands/chat.ts",
            "apps/cli-app/src/chat/ChatDriver.ts",
            "packages/domain/src/ChatTurnOptions.ts",
          ]) {
            const [incremental, fresh] = yield* Effect.all([
              fs.readFileString(`${cli.workdir}/mcp-incremental/${path}`),
              fs.readFileString(`${cli.workdir}/mcp-fresh/${path}`),
            ]);

            assert.strictEqual(incremental, fresh, path);
          }

          yield* cli.withinProject("mcp-incremental", function* (project) {
            yield* project.expectTypeCheckPasses();
            const driver = "apps/cli-app/src/chat/ChatDriver.ts";

            const readDriver = fs
              .readFileString(`${project.dir}/${driver}`)
              .pipe(Effect.orDie);

            const contents = yield* readDriver;

            const custom = contents.replace(
              "turn.ai.stream({ prompt })",
              "turn.ai.stream({ prompt, ...Object.freeze({ toolkit: turn.ai.toolkit }) })",
            );

            assert.notStrictEqual(custom, contents);
            yield* project.writeFile(driver, custom);

            const conflict = yield* cli.run(
              "add",
              "--root",
              `${cli.workdir}/mcp-incremental`,
              "--target",
              "cli/:cli-chat-mcp-tools",
              "--yes",
            );

            assert.notStrictEqual(conflict.exitCode, 0);
            assert.include(
              conflict.stdout + conflict.stderr,
              "Conflicting value for makeGenerate.toolkit",
            );
            assert.strictEqual(yield* readDriver, custom);
          });
        }).pipe(Effect.provide(NodeServices.layer)),
      { timeout: 180_000 },
    );

    it.effect(
      "runs discovery-to-briefing across real MCP and API servers",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;

          const created = yield* cli.run(
            "create",
            "mcp-paired-example",
            "--root",
            cli.workdir,
            "--target",
            "server-mcp/remote:mcp-prompt-briefing,mcp-skill-workshop-checklist",
            "--target",
            "server/:server-chat-mcp-tools,server-chat-mcp-resources,server-chat-mcp-prompts",
            "--yes",
            "--no-git",
          );

          assert.strictEqual(
            created.exitCode,
            0,
            created.stdout + created.stderr,
          );

          const model = (yield* readFixture("mcp-model.ts.txt"))
            .replaceAll('"mcp__double"', '"mcp__calculate"')
            .replace("params: { value: 21 }", 'params: { expression: "6 * 7" }')
            .replace(
              "requests.push(options);",
              'requests.push(options); console.log("PAIR_MODEL_REQUEST", JSON.stringify({ tools: options.tools.map((tool) => tool.name), messages: options.prompt.content }));',
            );

          const probe = yield* readFixture("mcp-pair.ts.txt");
          yield* cli.withinProject("mcp-paired-example", function* (project) {
            yield* project.expectTypeCheckPasses();
            yield* project.expectFileNotExists(
              "apps/server-api/src/examples/McpChat.ts",
            );
            yield* project.expectFileNotContaining(
              "apps/server-api/package.json",
              "example:mcp",
            );
            yield* project.writeFile("packages/ai/src/LanguageModel.ts", model);
            yield* project.writeFile("apps/server-api/mcp-pair.ts", probe);

            const result = yield* project.exec(
              "bun",
              "apps/server-api/mcp-pair.ts",
            );

            assert.strictEqual(
              result.exitCode,
              0,
              result.stdout + result.stderr,
            );
            assert.include(result.stdout, "MCP paired example passed");
          });
        }),
      { timeout: 120_000 },
    );

    it.effect(
      "executes local and remote model-selected tools, prepares selected context, and owns connection cleanup",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;

          const created = yield* cli.run(
            "create",
            "mcp-chat-apps",
            "--root",
            cli.workdir,
            "--target",
            "cli/:cli-command-chat-ask,cli-command-chat-terminal,cli-chat-mcp-tools,cli-chat-mcp-resources,cli-chat-mcp-prompts",
            "--target",
            "server/:server-chat-mcp-tools,server-chat-mcp-resources,server-chat-mcp-prompts",
            "--target",
            "server/plain:server-chat-rpc",
            "--yes",
            "--no-git",
          );

          assert.strictEqual(
            created.exitCode,
            0,
            created.stdout + created.stderr,
          );
          const model = yield* readFixture("mcp-model.ts.txt");
          const scenarios = yield* readFixture("mcp-scenarios.ts.txt");
          yield* cli.withinProject("mcp-chat-apps", function* (project) {
            yield* project.expectFileNotExists("packages/mcp/package.json");
            yield* project.expectFileNotExists(
              "apps/cli-app/src/commands/mcpTools.ts",
            );

            const help = yield* project.exec(
              "bun",
              "apps/cli-app/src/index.ts",
              "--help",
            );

            assert.strictEqual(help.exitCode, 0, help.stderr);
            assert.include(help.stdout, "ask");
            assert.notInclude(help.stdout, "mcp-tools");
            // Replace only the generated external model provider. The app drivers,
            // chat service, agentic loop, MCP transport, and tools remain real.
            yield* project.writeFile("packages/ai/src/LanguageModel.ts", model);
            yield* project.writeFile(
              "apps/cli-app/mcp-scenarios.ts",
              scenarios,
            );

            const result = yield* project.exec(
              "bun",
              "apps/cli-app/mcp-scenarios.ts",
            );

            assert.strictEqual(
              result.exitCode,
              0,
              result.stdout + result.stderr,
            );
            assert.include(result.stdout, "MCP chat integration passed");
          });
        }),
      { timeout: 120_000 },
    );
  });
});
