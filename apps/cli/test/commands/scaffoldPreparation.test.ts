import { assert, describe, it } from "@effect/vitest";
import * as MockTerminal from "@repo/tui/test/MockTerminal";
import { Effect, Schema } from "effect";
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
  it.effect("uses the same candidate commands for plan and dry-run", () =>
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
        }).pipe(Effect.flatMap(({ stdout }) => decodePlan(stdout.join("\n"))));

        const plan = yield* readPlan;
        const dryRun = yield* run([...add, "--dry-run", "--show-files"]);
        const preview = dryRun.stdout.join("\n");
        assert.include(
          plan.conflicts.map(({ path }) => path),
          "packages/domain/README.md",
        );
        assert.include(preview, "override replaces the entire file");
        assert.isNotEmpty(plan.finalize);
        for (const { command } of plan.finalize)
          assert.include(preview, command);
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
        assert.strictEqual(yield* fs.readFileString(manifest), manifestBefore);
        assert.strictEqual(yield* fs.readFileString(readme), custom);
      }),
    ),
  );

  it.effect(
    "keeps the saved configuration when create is declined at Apply",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const { run, directory, fs, path, readConfig } =
            yield* catalogSourcesFixture;
          const error = yield* run(
            [
              "create",
              "declined",
              "--root",
              directory,
              "--target",
              "package/domain:domain-api-contracts",
              "--no-git",
            ],
            {
              input: Effect.gen(function* () {
                yield* MockTerminal.inputKey("enter"); // Confirm Blueprint.
                yield* MockTerminal.inputKey("tab"); // Decline Apply.
                yield* MockTerminal.inputKey("enter");
              }),
            },
          ).pipe(Effect.flip);

          assert.propertyVal(error, "_tag", "ScaffoldAborted");
          assert.propertyVal(yield* readConfig("declined"), "name", "declined");
          assert.isFalse(
            yield* fs.exists(path.join(directory, "declined", "package.json")),
          );
        }),
      ),
  );
});
