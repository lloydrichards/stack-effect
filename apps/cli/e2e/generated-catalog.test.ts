import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { expectGeneratedCatalogLintPasses } from "./fixtures/generated-catalog-lint";
import { CLI } from "./harness";

const recipes = [
  {
    name: "official-postgres-worker",
    args: [
      "--runtime",
      "bun",
      "--monorepo",
      "nx",
      "--target",
      "client-react/react-web:client-react-http-api-worker",
      "--target",
      "server/api:server-http-api-todos",
      "--target",
      "package-db/db:package-db-postgres",
      "--telemetry",
      "traces",
      "--telemetry",
      "metrics",
      "--telemetry",
      "logs",
    ],
  },
  {
    name: "official-node-sqlite",
    args: [
      "--runtime",
      "node",
      "--package-manager",
      "pnpm",
      "--monorepo",
      "turbo",
      "--target",
      "server/api:server-http-api-todos",
      "--target",
      "package-db/db:package-db-sqlite",
      "--target",
      "cli/:cli-command-chat-ask",
    ],
  },
] as const;

layer(CLI.layer)("generated catalog lint", (it) => {
  for (const { name, args } of recipes) {
    it.effect(
      `lints production source throughout the ${name} recipe`,
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;

          yield* cli.run(
            "create",
            name,
            "--root",
            cli.workdir,
            ...args,
            "--yes",
            "--no-git",
          );
          yield* cli.expectExitCode(0);
          yield* cli.withinProject(name, function* (project) {
            yield* expectGeneratedCatalogLintPasses(project);
          });
        }),
      { timeout: 120_000 },
    );
  }

  it.effect(
    "lints production source throughout the generated Deno catalog",
    () =>
      Effect.gen(function* () {
        const cli = yield* CLI;

        yield* cli.run(
          "catalog",
          "workspace",
          "reset",
          "--runtime",
          "deno",
          "--root",
          `${cli.workdir}/catalog-deno`,
        );
        yield* cli.expectExitCode(0);
        yield* cli.withinProject("catalog-deno", function* (project) {
          yield* expectGeneratedCatalogLintPasses(project);
        });
      }),
    { timeout: 120_000 },
  );
});
