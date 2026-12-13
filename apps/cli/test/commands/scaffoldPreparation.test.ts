import { stripVTControlCharacters } from "node:util";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { TestTerminal } from "effect/testing";
import {
  catalogSourcesFixture,
  withNodeServices,
} from "../fixtures/catalogSources";

const decodePlan = Schema.decodeEffect(
  Schema.fromJsonString(
    Schema.Struct({
      conflicts: Schema.Array(Schema.Struct({ path: Schema.String })),
      outcomes: Schema.Array(
        Schema.Struct({ path: Schema.String, classification: Schema.String }),
      ),
      finalize: Schema.Array(Schema.Struct({ command: Schema.String })),
    }),
  ),
);

describe("scaffold preparation", () => {
  it.effect("previews create when the config link has no target yet", () =>
    withNodeServices(
      Effect.gen(function* () {
        const { run, directory, fs, path } = yield* catalogSourcesFixture;
        const root = path.join(directory, "preview");
        const link = path.join(root, "stack.effect.json");
        yield* fs.makeDirectory(root);
        yield* fs.symlink("settings.json", link);

        const { stdout } = yield* run([
          "create",
          "preview",
          "--root",
          directory,
          "--target",
          "package/domain:domain-api-contracts",
          "--dry-run",
          "--show-files",
          "--no-git",
        ]);

        assert.include(
          stripVTControlCharacters(stdout.join("\n")),
          "+ packages/domain/package.json",
        );
        assert.strictEqual(yield* fs.readLink(link), "settings.json");
        assert.deepStrictEqual(yield* fs.readDirectory(root), [
          "stack.effect.json",
        ]);
        assert.strictEqual((yield* fs.lstat(link)).type, "SymbolicLink");
      }),
    ),
  );

  it.effect("previews add through a readable configuration symlink", () =>
    withNodeServices(
      Effect.gen(function* () {
        const { run, directory, fs, path } = yield* catalogSourcesFixture;
        const config = '{"name":"preview","runtime":{"_tag":"bun"}}\n';
        const settings = path.join(directory, "settings.json");
        const link = path.join(directory, "stack.effect.json");
        yield* fs.writeFileString(settings, config);
        yield* fs.symlink("settings.json", link);

        const { stdout, executed } = yield* run([
          "add",
          "--root",
          directory,
          "--yes",
          "--target",
          "package/domain:domain-api-contracts",
          "--dry-run",
          "--show-files",
        ]);

        assert.include(
          stripVTControlCharacters(stdout.join("\n")),
          "+ packages/domain/package.json",
        );
        assert.isEmpty(executed);
        assert.sameMembers(yield* fs.readDirectory(directory), [
          "settings.json",
          "stack.effect.json",
        ]);
        assert.strictEqual(yield* fs.readFileString(settings), config);
        assert.strictEqual(yield* fs.readLink(link), "settings.json");
      }),
    ),
  );

  it.effect(
    "uses the same candidate commands for plan and dry-run",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const { run, directory, fs, path } = yield* catalogSourcesFixture;

          const nestedRoot = path.join(
            directory,
            "parent-with-a-long-directory-name",
            "another-nested-directory",
          );

          const create = yield* run([
            "create",
            "prepared",
            "--root",
            nestedRoot,
            "--target",
            "package/library:package-library",
            "--no-git",
            "--yes",
          ]);

          const root = path.join(nestedRoot, "prepared");
          assert.include(
            create.stdout.join("\n"),
            `Open the project directory at ${root}`,
          );
          const domain = path.join(root, "packages", "domain");
          const readme = path.join(domain, "README.md");
          const manifest = path.join(domain, "package.json");
          const custom = "# Maintained by the team\n";
          yield* fs.makeDirectory(domain, { recursive: true });
          yield* fs.writeFileString(readme, custom);

          const add = [
            "add",
            "--root",
            root,
            "--yes",
            "--target",
            "package/domain:domain-api-contracts",
          ];

          const readPlan = run(["plan", "--root", root, "--format", "raw"], {
            stdin: {
              selection: {
                targets: [
                  {
                    identity: { kind: "package", name: "domain" },
                    modules: [{ id: "domain-api-contracts" }],
                  },
                ],
              },
            },
          }).pipe(
            Effect.flatMap(({ stdout }) => decodePlan(stdout.join("\n"))),
          );

          const plan = yield* readPlan;
          const dryRun = yield* run([...add, "--dry-run", "--show-files"]);
          const preview = stripVTControlCharacters(dryRun.stdout.join("\n"));
          assert.include(
            plan.conflicts.map(({ path }) => path),
            "packages/domain/README.md",
          );
          assert.include(preview, "override replaces the entire file");
          assert.isNotEmpty(plan.finalize);

          for (const { command } of plan.finalize)
            assert.include(preview, command);
          assert.include(preview, "+ packages/domain/package.json");
          assert.notInclude(preview, "~ packages/domain/README.md");
          assert.strictEqual(yield* fs.readFileString(readme), custom);
          assert.isEmpty(dryRun.executed);
          assert.isFalse(yield* fs.exists(manifest));

          const applied = yield* run(add);
          assert.include(applied.stdout.join("\n"), "bun run dev");
          assert.notInclude(
            applied.stdout.join("\n"),
            `Open the project directory at ${root}`,
          );
          const manifestBefore = yield* fs.readFileString(manifest);
          const repeat = yield* readPlan;
          assert.deepInclude(repeat.outcomes, {
            path: "packages/domain/src/Api.ts",
            classification: "unchanged",
          });
          yield* run(add);
          assert.strictEqual(
            yield* fs.readFileString(manifest),
            manifestBefore,
          );
          assert.strictEqual(yield* fs.readFileString(readme), custom);
        }),
      ),
    30_000,
  );

  it.effect(
    "leaves no configuration when create is declined, so create can run again",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const { run, directory, fs, path, readConfig } =
            yield* catalogSourcesFixture;

          const create = [
            "create",
            "declined",
            "--root",
            directory,
            "--target",
            "package/domain:domain-api-contracts",
            "--no-git",
          ];

          const error = yield* run(create, {
            input: Effect.gen(function* () {
              yield* TestTerminal.inputKey("enter"); // Confirm Blueprint.
              yield* TestTerminal.inputKey("tab"); // Decline Apply.
              yield* TestTerminal.inputKey("enter");
            }),
          }).pipe(Effect.flip);

          assert.propertyVal(error, "_tag", "ScaffoldAborted");
          assert.isFalse(
            yield* fs.exists(
              path.join(directory, "declined", "stack.effect.json"),
            ),
          );

          yield* run([...create, "--yes"]);
          assert.propertyVal(yield* readConfig("declined"), "name", "declined");
          assert.isTrue(
            yield* fs.exists(path.join(directory, "declined", "package.json")),
          );
        }),
      ),
  );
});
