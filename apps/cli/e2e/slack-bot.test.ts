import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Effect, FileSystem } from "effect";
import { labsCatalogArgs } from "./fixtures/labs-source";
import { CLI } from "./harness";

layer(CLI.layer)("generated Slack integration", (it) => {
  const nodeDev = "node --env-file-if-exists=.env --import tsx src/index.ts";

  const nodeWatch =
    "node --watch --env-file-if-exists=.env --import tsx src/index.ts";

  const ffi =
    "--allow-env --allow-net --allow-read --allow-write --allow-ffi src/index.ts";

  const denoDev = `deno run --env-file=.env ${ffi}`;
  const denoWatch = `deno run --watch --env-file=.env ${ffi}`;

  for (const { project, runtime, dev, watch, existingDev, existingWatch } of [
    {
      project: "previous-node",
      runtime: "node",
      dev: nodeDev,
      watch: nodeWatch,
      existingDev: "tsx src/index.ts",
      existingWatch: "tsx watch src/index.ts",
    },
    {
      project: "custom-node",
      runtime: "node",
      dev: nodeDev,
      watch: nodeWatch,
      existingDev: "tsx src/team.ts",
      existingWatch: "tsx watch src/index.ts",
    },
    {
      project: "current-deno-sqlite",
      runtime: "deno",
      dev: denoDev,
      watch: denoWatch,
      existingDev: denoDev,
      existingWatch: denoWatch,
    },
    {
      project: "previous-deno-sqlite",
      runtime: "deno",
      dev: denoDev,
      watch: denoWatch,
      existingDev: `deno run ${ffi}`,
      existingWatch: `deno run --watch ${ffi}`,
    },
  ]) {
    it.effect(
      `adds Slack to ${project} while respecting existing launch scripts`,
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const fs = yield* FileSystem.FileSystem;
          const root = `${cli.workdir}/${project}`;
          const path = `${root}/apps/api/package.json`;
          yield* cli.run(
            "create",
            project,
            ...labsCatalogArgs.filter((arg) => arg !== "--trust"),
            "--root",
            cli.workdir,
            "--runtime",
            runtime,
            "--target",
            runtime === "deno"
              ? "server/api:server-cluster-counter"
              : "server/api:server-http-api",
            "--yes",
            "--no-git",
          );
          yield* cli.expectExitCode(0);
          const generated = yield* fs.readFileString(path);
          assert.include(generated, dev);
          assert.include(generated, watch);

          const before = generated
            .replace(dev, existingDev)
            .replace(watch, existingWatch);

          yield* fs.writeFileString(path, before);

          yield* cli.run(
            "add",
            "--root",
            root,
            "--target",
            "server/api:server-slack-bot",
            "--yes",
          );
          yield* cli.expectExitCode(0);
          const after = yield* fs.readFileString(path);

          if (project === "custom-node") {
            assert.strictEqual(after, before);

            return;
          }

          assert.include(after, '"@effect/chat-slack":');
          assert.include(after, '"@repo/chat-bot":');
          assert.include(after, dev);
          assert.include(after, watch);
        }).pipe(Effect.provide(NodeServices.layer)),
    );
  }

  it.effect(
    "adds Slack settings once to the selected server's edited example",
    () =>
      Effect.gen(function* () {
        const cli = yield* CLI;
        const fs = yield* FileSystem.FileSystem;
        const root = `${cli.workdir}/env`;
        const example = `${root}/apps/api/.env.example`;
        const sibling = `${root}/apps/support/.env.example`;
        yield* cli.run(
          "create",
          "env",
          ...labsCatalogArgs.filter((arg) => arg !== "--trust"),
          "--root",
          cli.workdir,
          "--target",
          "server/api:server-http-api",
          "--target",
          "server/support:server-http-api",
          "--yes",
          "--no-git",
        );
        yield* cli.expectExitCode(0);
        assert.include(
          yield* fs.readFileString(`${root}/README.md`),
          "(apps/api/.env.example)",
        );
        const original = yield* fs.readFileString(sibling);
        assert.include(original, "HELLO_RATE_LIMIT=0");

        const edited =
          original.replace("PORT=9000", "PORT=19137") + "# team settings\n";

        yield* fs.writeFileString(example, edited);
        yield* fs.writeFileString(`${root}/apps/api/.env`, "PORT=19137\n");

        const addSlack = cli.run(
          "add",
          "--root",
          root,
          "--target",
          "server/api:server-slack-bot",
          "--yes",
        );

        yield* addSlack;
        yield* cli.expectExitCode(0);
        const expanded = yield* fs.readFileString(example);
        assert.isTrue(expanded.startsWith(edited));
        assert.include(expanded, "SLACK_BOT_ENABLED=false");
        assert.lengthOf(
          expanded.match(/^SLACK_SIGNING_SECRET=<SECRET-KEY>$/gmu) ?? [],
          1,
        );
        yield* addSlack;
        yield* cli.expectExitCode(0);
        assert.strictEqual(yield* fs.readFileString(example), expanded);
        assert.strictEqual(yield* fs.readFileString(sibling), original);
        assert.strictEqual(
          yield* fs.readFileString(`${root}/apps/api/.env`),
          "PORT=19137\n",
        );
      }).pipe(Effect.provide(NodeServices.layer)),
  );

  it.effect(
    "extends an edited webhook guide when another server adds providers",
    () =>
      Effect.gen(function* () {
        const cli = yield* CLI;
        const fs = yield* FileSystem.FileSystem;
        const root = `${cli.workdir}/webhook-guides`;
        const guide = `${root}/.docs/development/webhooks.md`;
        const legacy = `${root}/apps/support/SLACK.md`;

        yield* cli.run(
          "create",
          "webhook-guides",
          ...labsCatalogArgs,
          "--root",
          cli.workdir,
          "--target",
          "server/support:server-slack-bot",
          "--typescript",
          "6",
          "--yes",
          "--no-git",
        );
        yield* cli.expectExitCode(0);
        const slack = yield* fs.readFileString(guide);
        assert.include(slack, "## Reply to a Slack mention");
        assert.include(slack, "Slack settings from `.env.example`");
        assert.notInclude(slack, "fixture:discord");
        assert.notInclude(slack, "fixture:github");
        assert.isFalse(yield* fs.exists(legacy));
        yield* fs.writeFileString(legacy, "# Support team setup\n");
        yield* fs.writeFileString(
          guide,
          slack.replace(
            "## Reply to a Slack mention",
            "## Reply to a Slack mention\n\nSend the test mention in #support.",
          ),
        );

        yield* cli.run(
          "add",
          "--root",
          root,
          "--target",
          "server/hooks:server-discord-interactions,server-github-issue-label",
          "--trust",
          "--yes",
        );
        yield* cli.expectExitCode(0);
        const expanded = yield* fs.readFileString(guide);
        assert.include(expanded, "Send the test mention in #support.");
        assert.include(expanded, "bun run fixture:discord");
        assert.include(expanded, "bun run fixture:github");
        assert.strictEqual(
          yield* fs.readFileString(legacy),
          "# Support team setup\n",
        );
        const index = yield* fs.readFileString(`${root}/.docs/README.md`);
        assert.lengthOf(
          index.match(/\(development\/webhooks\.md\)/gu) ?? [],
          1,
        );
      }).pipe(Effect.provide(NodeServices.layer)),
  );

  it.effect(
    "adds the shared bot to a named server and routes a signed mention",
    () =>
      Effect.gen(function* () {
        const cli = yield* CLI;

        const created = yield* cli.run(
          "create",
          "slack-bot",
          ...labsCatalogArgs,
          "--root",
          cli.workdir,
          "--target",
          "server/support:server-slack-bot",
          "--yes",
          "--no-git",
        );

        assert.strictEqual(
          created.exitCode,
          0,
          created.stdout + created.stderr,
        );

        const fs = yield* FileSystem.FileSystem;

        const fixture = yield* fs.readFileString(
          new URL("./fixtures/slack-mention.ts.txt", import.meta.url).pathname,
        );

        yield* cli.withinProject("slack-bot", function* (project) {
          const server = "apps/support";
          const bot = "packages/chat-bot/src/Bot.ts";
          yield* project.expectTypeCheckPasses();
          yield* project.expectBuildSucceeds();
          yield* project.expectFileContaining(
            `${server}/slack-app.yml`,
            "app_mention",
          );
          yield* project.expectFileContaining(
            `${server}/.env.example`,
            "SLACK_SIGNING_SECRET",
          );
          yield* project.expectFileNotExists("apps/server-api/package.json");
          yield* project.expectFileNotContaining(
            `${server}/package.json`,
            "fixture:slack",
          );
          yield* project.expectFileNotExists(
            `${server}/src/fixtures/slack-mention.ts`,
          );
          const scenario = `${server}/slack.scenario.ts`;
          yield* project.writeFile(scenario, fixture);
          yield* project.expectCommandSucceeds(
            "signed Slack mention",
            "bun",
            scenario,
          );

          const botSource = yield* fs
            .readFileString(`${project.dir}/${bot}`)
            .pipe(Effect.orDie);

          yield* project.writeFile(bot, botSource.replace('"pong"', '"hello"'));
          yield* project.expectCommandSucceeds(
            "edited bot reply",
            "bun",
            scenario,
            "hello",
          );
        });
      }).pipe(Effect.provide(NodeServices.layer)),
    { timeout: 120_000 },
  );
});
