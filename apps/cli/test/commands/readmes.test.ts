import { assert, describe, it } from "@effect/vitest";
import { Effect, FileSystem, Schema } from "effect";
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
    "preserves an edited telemetry project when a manual index upgrade is followed by adding databases",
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

          // The telemetry pilot shipped this index without section markers.
          const oldIndex =
            [
              "# Team handbook",
              "[Browse the guides in this checkout](./), or run `rg --files .docs` from the workspace root. Telemetry modules add their instructions to `.docs/development/telemetry.md`.",
              "You can edit guide headings and text. Keep the HTML comments around each section so `stack-effect add` recognizes your edits when it adds another section.",
              "For installation and package locations, see the [project README](../README.md).",
              "## Commands",
              "Run `bun run check:team` before a release.",
            ].join("\n\n") + "\n";

          yield* fs.writeFileString(index, oldIndex);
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
          assert.include(
            instructions,
            "For installation and package locations, see the [project README](../README.md).",
          );

          const heading = instructions.match(
            /^## Guides\n[\s\S]*?^<!-- stack-effect:guide -->$/mu,
          )?.[0];

          assert.isDefined(heading);

          // Copy the Markdown the default plan gives an agent before running add.
          const [insertions = ""] =
            instructions.split(/^Uninstalled guides$/mu);

          const blocks = Array.from(
            insertions.matchAll(
              /^<!-- stack-effect:section ([\w-]+) -->\n[\s\S]*?^<!-- stack-effect:end \1 -->$/gmu,
            ),
            ([block]) => block,
          );

          const manual =
            [oldIndex.trimEnd(), heading, ...blocks].join("\n\n") + "\n";

          assert.deepEqual(topicLinks(manual), ["database.md", "telemetry.md"]);
          yield* fs.writeFileString(index, manual);
          assert.strictEqual((yield* planIndex).classification, "unchanged");

          yield* run([...add, "package-db/primary:package-db-sqlite"]);
          const upgraded = yield* fs.readFileString(index);
          assert.strictEqual(upgraded, manual);
          assert.sameMembers(topicLinks(upgraded), [
            "database.md",
            "telemetry.md",
          ]);
          assert.include(upgraded, "# Team handbook");
          assert.include(
            upgraded,
            "Run `bun run check:team` before a release.",
          );
          assert.strictEqual(yield* fs.readFileString(telemetry), grafana);

          const sqlite = yield* fs.readFileString(database);
          assert.match(sqlite, /^## .*SQLite/imu);
          assert.notMatch(sqlite, /^## .*(?:Postgres|D1)/imu);

          const teamIndex = upgraded.replace(
            "[Database](",
            "[Our database runbook](",
          );

          const edited = sqlite.replace(
            /^## .*SQLite.*$/imu,
            "## Our SQLite handbook",
          );

          assert.include(teamIndex, "[Our database runbook](");
          yield* fs.writeFileString(index, teamIndex);
          yield* fs.writeFileString(database, edited);

          const both = [
            ...add,
            "package-db/cache:package-db-sqlite",
            "--target",
            "package-db/team/reporting:package-db-postgres",
          ];

          yield* run(both);
          const expanded = yield* fs.readFileString(database);
          assert.include(expanded, "## Our SQLite handbook");
          assert.lengthOf(expanded.match(/^## .*SQLite/gimu) ?? [], 1);
          assert.lengthOf(expanded.match(/^## .*Postgres/gimu) ?? [], 1);
          assert.strictEqual(yield* fs.readFileString(index), teamIndex);
          assert.strictEqual(yield* fs.readFileString(telemetry), grafana);

          yield* run(both);
          assert.strictEqual(yield* fs.readFileString(database), expanded);
          assert.strictEqual(yield* fs.readFileString(index), teamIndex);
          assert.strictEqual(yield* fs.readFileString(telemetry), grafana);
        }),
      ),
    30_000,
  );
});
