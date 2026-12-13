import { stripVTControlCharacters } from "node:util";
import { assert, describe, it } from "@effect/vitest";
import { Effect, FileSystem, Schema } from "effect";
import { TestTerminal } from "effect/testing";
import {
  catalogSourcesFixture,
  withNodeServices,
} from "../fixtures/catalogSources";

const topicLinks = (index: string) =>
  Array.from(
    index.matchAll(/\]\((?:\.\/)?development\/([^()]+\.md)\)/gu),
    ([, topic]) => topic,
  );

const decodeGuidePlan = Schema.decodeEffect(
  Schema.fromJsonString(
    Schema.Struct({
      files: Schema.Array(
        Schema.Struct({
          path: Schema.String,
          classification: Schema.String,
          instructions: Schema.Array(Schema.String),
        }),
      ),
    }),
  ),
);

describe("generated README CLI contract", () => {
  it.effect(
    "keeps the initial recipe and user-written guides during add --yes",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const { run, directory } = yield* catalogSourcesFixture;
          const fs = yield* FileSystem.FileSystem;
          const root = `${directory}/readme-app`;
          yield* run([
            "create",
            "readme-app",
            "--root",
            directory,
            "--target",
            "package/library:package-library",
            "--yes",
            "--no-git",
          ]);
          const initial = yield* fs.readFileString(`${root}/README.md`);
          assert.include(initial, "## Initial scaffold recipe");
          assert.include(initial, "--target package/library:package-library");
          assert.include(initial, "https://stack-effect.lloydrichards.dev");
          const rootContents = `${initial}\nOur team's setup instructions.\n`;

          const libraryContents =
            "# Our library\n\nOur public API documentation.\n";

          yield* fs.writeFileString(`${root}/README.md`, rootContents);
          yield* fs.writeFileString(
            `${root}/packages/library/README.md`,
            libraryContents,
          );
          yield* run([
            "add",
            "--root",
            root,
            "--target",
            "package/library:package-library",
            "--target",
            "server/api:server-http-api",
            "--yes",
          ]);
          assert.strictEqual(
            yield* fs.readFileString(`${root}/README.md`),
            rootContents,
          );
          assert.strictEqual(
            yield* fs.readFileString(`${root}/packages/library/README.md`),
            libraryContents,
          );
          assert.include(
            yield* fs.readFileString(`${root}/apps/api/README.md`),
            "ALLOWED_ORIGINS",
          );
          assert.isTrue(yield* fs.exists(`${root}/apps/api/src/index.ts`));
        }),
      ),
  );

  it.effect(
    "adds guides from a plain Markdown plan and preserves edited guide prose",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const { run, directory, fs } = yield* catalogSourcesFixture;
          const root = `${directory}/observed-app`;
          const add = ["add", "--yes", "--root", root, "--target"];
          const index = `${root}/.docs/README.md`;
          const telemetry = `${root}/.docs/development/telemetry.md`;
          const database = `${root}/.docs/development/database.md`;

          yield* run([
            "init",
            "observed-app",
            "--root",
            directory,
            "--yes",
            "--no-git",
          ]);
          assert.deepEqual(topicLinks(yield* fs.readFileString(index)), []);
          assert.isFalse(yield* fs.exists(database));
          assert.isFalse(yield* fs.exists(telemetry));

          yield* run([...add, "workspace/root:workspace-telemetry-lgtm"]);
          assert.deepEqual(topicLinks(yield* fs.readFileString(index)), [
            "telemetry.md",
          ]);

          const grafana = (yield* fs.readFileString(telemetry)).replace(
            "3300/explore",
            "4330/explore",
          );

          assert.include(grafana, "4330/explore");

          const teamNotes = "Run the team checks before a release.";

          const teamIndex = (yield* fs.readFileString(index)).replace(
            "## Commands",
            "## Commands\n\n" + teamNotes,
          );

          yield* fs.writeFileString(index, teamIndex);
          yield* fs.writeFileString(telemetry, grafana);

          const planIndex = Effect.gen(function* () {
            const { stdout } = yield* run(["plan", "--root", root], {
              stdin: {
                selection: {
                  targets: [
                    {
                      identity: { kind: "workspace", name: "root" },
                      modules: [],
                    },
                    {
                      identity: { kind: "package-db", name: "primary" },
                      modules: [{ id: "package-db-sqlite" }],
                    },
                  ],
                },
              },
            });

            const { files } = yield* decodeGuidePlan(stdout.join("\n"));
            const file = files.find(({ path }) => path === ".docs/README.md");
            assert.isDefined(file);

            return file;
          });

          const planned = yield* planIndex;
          assert.strictEqual(planned.classification, "modify");
          const instructions = planned.instructions.join("\n");
          assert.include(instructions, "## Guides");
          assert.include(instructions, "[Database](development/database.md)");
          assert.notInclude(instructions, "stack-effect:");

          yield* run([...add, "package-db/primary:package-db-sqlite"]);
          const expandedIndex = yield* fs.readFileString(index);
          assert.sameMembers(topicLinks(expandedIndex), [
            "database.md",
            "telemetry.md",
          ]);
          assert.include(expandedIndex, teamNotes);
          assert.notInclude(expandedIndex, "<!-- stack-effect:");
          assert.strictEqual((yield* planIndex).classification, "unchanged");
          assert.strictEqual(yield* fs.readFileString(telemetry), grafana);

          const sqlite = yield* fs.readFileString(database);
          assert.match(sqlite, /^## .*SQLite/imu);
          assert.notMatch(sqlite, /^## .*(?:Postgres|D1)/imu);

          const editedIndex = expandedIndex.replace(
            "[Database](",
            "[Our database runbook](",
          );

          const edited = sqlite.replace(
            "## Migrate and check SQLite",
            "## Migrate and check SQLite\n\nFollow our database runbook.",
          );

          assert.include(editedIndex, "[Our database runbook](");
          yield* fs.writeFileString(index, editedIndex);
          yield* fs.writeFileString(database, edited);

          const both = [
            ...add,
            "package-db/cache:package-db-sqlite",
            "--target",
            "package-db/team/reporting:package-db-postgres",
          ];

          yield* run(both);
          const expanded = yield* fs.readFileString(database);
          assert.include(expanded, "Follow our database runbook.");
          assert.notInclude(expanded, "<!-- stack-effect:");
          assert.lengthOf(expanded.match(/^## .*SQLite/gimu) ?? [], 1);
          assert.lengthOf(expanded.match(/^## .*Postgres/gimu) ?? [], 1);
          assert.strictEqual(yield* fs.readFileString(index), editedIndex);
          assert.strictEqual(yield* fs.readFileString(telemetry), grafana);

          yield* run(both);
          assert.strictEqual(yield* fs.readFileString(database), expanded);
          assert.strictEqual(yield* fs.readFileString(index), editedIndex);
          assert.strictEqual(yield* fs.readFileString(telemetry), grafana);
        }),
      ),
    30_000,
  );

  it.effect("shows the guide replacement before add writes an override", () =>
    withNodeServices(
      Effect.gen(function* () {
        const { run, directory, fs } = yield* catalogSourcesFixture;
        const root = directory + "/guide-conflict";
        const index = root + "/.docs/README.md";

        yield* run([
          "init",
          "guide-conflict",
          "--root",
          directory,
          "--yes",
          "--no-git",
        ]);
        const initial = yield* fs.readFileString(index);
        const edited = "# Team index\n\nTeam-only note.\n";
        yield* fs.writeFileString(index, edited);

        const { terminalOutput } = yield* run(
          [
            "add",
            "--root",
            root,
            "--target",
            "package-db/primary:package-db-sqlite",
          ],
          {
            input: Effect.gen(function* () {
              yield* Effect.forEach(
                Array.from({ length: 28 }),
                () => TestTerminal.inputKey("down"),
                { discard: true },
              );
              yield* TestTerminal.inputKey("tab"); // Select override.
              yield* TestTerminal.inputKey("enter");
              yield* TestTerminal.inputKey("enter"); // Skip the root README conflict.
              yield* TestTerminal.inputKey("enter"); // Apply the reviewed changes.
              yield* TestTerminal.inputKey("enter");
            }),
          },
        );

        const transcript = stripVTControlCharacters(terminalOutput.join("\n"));
        const applyPrompt = transcript.indexOf("Apply changes?");

        assert.isAbove(applyPrompt, 0);

        const review = transcript.slice(0, applyPrompt);

        assert.include(
          review,
          "Replace .docs/README.md with the generated file?",
        );
        assert.include(review, "-# Team index");
        assert.include(review, "-Team-only note.");
        assert.include(review, "+# Project guides");
        assert.include(review, "+- [Database](development/database.md)");
        assert.include(
          transcript.slice(applyPrompt),
          "+++ .docs/README.md (override)",
        );

        const resolved = yield* fs.readFileString(index);

        assert.strictEqual(
          resolved,
          initial.replace(
            "- [Testing]",
            "- [Database](development/database.md) — Run migrations and check your database connection.\n- [Testing]",
          ),
        );
      }),
    ),
  );
});
