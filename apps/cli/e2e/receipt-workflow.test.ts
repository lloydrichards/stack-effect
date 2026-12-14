import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Effect, FileSystem } from "effect";
import { expectGeneratedCatalogLintPasses } from "./fixtures/generated-catalog-lint";
import { labsCatalogArgs, labsFixtureUrl } from "./fixtures/labs-source";
import { CLI } from "./harness";

layer(CLI.layer)("generated receipt workflow", (it) => {
  it.effect(
    "lints and type-checks the receipt API with Postgres and all telemetry signals",
    () =>
      Effect.gen(function* () {
        const cli = yield* CLI;
        const name = "receipt-postgres";

        const created = yield* cli.run(
          "create",
          name,
          ...labsCatalogArgs,
          "--root",
          cli.workdir,
          "--target",
          "server/api:server-workflow-receipt",
          "--target",
          "package-db/db:package-db-postgres",
          "--telemetry",
          "traces",
          "--telemetry",
          "metrics",
          "--telemetry",
          "logs",
          "--yes",
          "--no-git",
        );

        assert.equal(created.exitCode, 0, created.stdout + created.stderr);

        yield* cli.withinProject(name, function* (project) {
          yield* expectGeneratedCatalogLintPasses(project);
          yield* project.expectTypeCheckPasses();
          yield* project.expectFileContaining(
            ".docs/development/workflows.md",
            "Receipt outcome metrics and logs are best effort.",
          );
        });
      }).pipe(Effect.provide(NodeServices.layer)),
    { timeout: 120_000 },
  );

  it.effect("adds receipt instructions to an edited workspace guide", () =>
    Effect.gen(function* () {
      const cli = yield* CLI;
      const fs = yield* FileSystem.FileSystem;
      const guide = ".docs/development/workflows.md";

      const created = yield* cli.run(
        "create",
        "receipt-guides",
        "--catalog",
        "official",
        "--catalog",
        `labs=${labsFixtureUrl}`,
        "--root",
        cli.workdir,
        "--runtime",
        "deno",
        "--target",
        "server/api:server-workflow-receipt",
        "--target",
        "package-db/db:package-db-sqlite",
        "--yes",
        "--no-git",
      );

      assert.equal(created.exitCode, 0, created.stdout + created.stderr);

      yield* cli.withinProject("receipt-guides", function* (project) {
        const initial = yield* fs
          .readFileString(`${project.dir}/${guide}`)
          .pipe(Effect.orDie);

        assert.include(
          initial,
          "curl http://localhost:9000/receipts/EXECUTION_ID",
        );
        assert.notInclude(initial, "Start receipt");
        assert.notInclude(initial, "workflow:run");
        yield* project.expectFileContaining(
          ".docs/README.md",
          "development/workflows.md",
        );
        yield* project.expectFileNotExists("apps/api/RECEIPTS.md");
        yield* project.writeFile(
          guide,
          initial.replace(
            "## Submit a receipt through the API",
            "## Submit a receipt through the API\n\nUse a staging receipt for this check.",
          ),
        );
        yield* project.writeFile(
          "apps/api/RECEIPTS.md",
          "Legacy server notes\n",
        );
        yield* project.writeFile("apps/desk/WORKFLOW.md", "Legacy CLI notes\n");

        const added = yield* cli.run(
          "add",
          "--root",
          project.dir,
          "--target",
          "cli/desk:cli-workflow-receipt",
          "--target",
          "client-react/portal:client-react-workflow-receipt",
          "--target",
          "client-foldkit/console:client-foldkit-workflow-receipt",
          "--yes",
        );

        assert.equal(added.exitCode, 0, added.stdout + added.stderr);

        const result = yield* fs
          .readFileString(`${project.dir}/${guide}`)
          .pipe(Effect.orDie);

        assert.include(result, "Use a staging receipt for this check.");
        assert.include(
          result,
          "deno task workflow:run workflow durable-demo --mode resume",
        );
        assert.lengthOf(
          result.match(/^## Track a receipt in the browser$/gmu) ?? [],
          1,
        );
        yield* project.expectFileContaining(
          "apps/api/RECEIPTS.md",
          "Legacy server notes",
        );
        yield* project.expectFileContaining(
          "apps/desk/WORKFLOW.md",
          "Legacy CLI notes",
        );
      });
    }).pipe(Effect.provide(NodeServices.layer)),
  );

  it.effect(
    "resumes both scheduled write retries across SQLite restarts",
    () =>
      Effect.gen(function* () {
        const cli = yield* CLI;

        const created = yield* cli.run(
          "create",
          "receipt-retry",
          ...labsCatalogArgs,
          "--root",
          cli.workdir,
          "--target",
          "cli/tools:cli-workflow-receipt",
          "--yes",
          "--no-git",
        );

        assert.equal(created.exitCode, 0, created.stdout + created.stderr);

        const fs = yield* FileSystem.FileSystem;

        const fixture = yield* fs.readFileString(
          new URL("./fixtures/receipt-retry.ts.txt", import.meta.url).pathname,
        );

        yield* cli.withinProject("receipt-retry", function* (project) {
          yield* project.writeFile("receipt-retry.ts", fixture);
          yield* Effect.forEach(
            ["1", "2", "3"],
            (attempt) =>
              project.expectCommandSucceeds(
                `run receipt write attempt ${attempt} in a fresh process`,
                "bun",
                "receipt-retry.ts",
                attempt,
              ),
            { discard: true },
          );
        });
      }).pipe(Effect.provide(NodeServices.layer)),
    { timeout: 120_000 },
  );
});
