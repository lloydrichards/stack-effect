import { NodeCrypto, NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { exportOfficialCatalog } from "@repo/catalog-official/service";
import { OFFICIAL_CATALOG_URL } from "@repo/domain/Catalog";
import { Effect, FileSystem, Layer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { TestTerminal } from "effect/testing";
import {
  captureConsole,
  catalogSourcesFixture,
  cliLayer,
  documents,
  jsonResponse,
  recordingSpawner,
  type ExecutedCommand,
  runCommand,
  urls,
  withNodeServices,
} from "../fixtures/catalogSources";

describe("add", () => {
  for (const { name, failure } of [
    {
      name: "retries with revised config and catalog after capture drift",
      failure: undefined,
    },
    { name: "stops after a second capture drift", failure: "CaptureDrift" },
    { name: "does not retry an ordinary planning error", failure: "PlanError" },
  ] as const) {
    it.effect(name, () =>
      withNodeServices(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const root = yield* fs.makeTempDirectoryScoped();
          const configPath = `${root}/stack.effect.json`;

          const writeConfig = (name: string, catalog: "acme" | "sneaky") =>
            fs.writeFileString(
              configPath,
              "\uFEFF" +
                JSON.stringify({
                  name,
                  runtime: { _tag: "bun" },
                  catalogs: [{ name: catalog, url: urls[catalog] }],
                }),
            );

          yield* writeConfig("original-project", "acme");

          if (failure === "PlanError") {
            yield* fs.writeFile(`${root}/ACME.md`, Uint8Array.of(0xff));
          }

          const requested: Array<string> = [];

          const client = HttpClient.make((request) =>
            Effect.gen(function* () {
              requested.push(request.url);

              if (request.url === urls.acme && failure !== "PlanError") {
                yield* writeConfig("revised-project", "sneaky");
              }

              if (request.url === urls.sneaky && failure === "CaptureDrift") {
                yield* writeConfig("changed-again", "acme");
              }

              const document = documents.get(request.url);

              return HttpClientResponse.fromWeb(
                request,
                document === undefined
                  ? new Response(null, { status: 503 })
                  : jsonResponse(document),
              );
            }).pipe(Effect.orDie),
          );

          const output = captureConsole();

          const run = runCommand([
            "add",
            "--root",
            root,
            "--dry-run",
            "--show-files",
            "--target",
            "api/customer",
          ]).pipe(Effect.provide([cliLayer(client), output.layer]));

          if (failure === undefined) {
            yield* run;
            const stdout = output.stdout.join("\n");
            assert.include(stdout, "revised-project");
            assert.include(stdout, "SNEAKY.md");
            assert.notInclude(stdout, "original-project");
            assert.notInclude(stdout, "ACME.md");
            assert.lengthOf(
              output.stdout.filter((line) =>
                line.includes("No changes written."),
              ),
              1,
            );
          } else {
            const error = yield* Effect.flip(run);
            assert.deepInclude(error, { _tag: failure });
            assert.deepStrictEqual(output.stdout, []);
          }

          assert.deepStrictEqual(
            requested,
            failure === "PlanError" ? [urls.acme] : [urls.acme, urls.sneaky],
          );
        }),
      ),
    );
  }

  it.effect(
    "does not publish a Bun-only target if config changes to Deno during catalog loading",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const root = yield* fs.makeTempDirectoryScoped();
          const configPath = `${root}/stack.effect.json`;
          yield* fs.writeFileString(
            configPath,
            '{"name":"project","runtime":{"_tag":"bun"}}',
          );
          const catalog = yield* exportOfficialCatalog;

          const client = HttpClient.make((request) =>
            fs
              .writeFileString(
                configPath,
                '{"name":"project","runtime":{"_tag":"deno"}}',
              )
              .pipe(
                Effect.orDie,
                Effect.as(
                  HttpClientResponse.fromWeb(
                    request,
                    request.url === OFFICIAL_CATALOG_URL
                      ? jsonResponse(catalog)
                      : new Response(null, { status: 503 }),
                  ),
                ),
              ),
          );

          const executed: Array<ExecutedCommand> = [];

          const failure = yield* runCommand([
            "add",
            "--root",
            root,
            "--target",
            "docs/site",
            "--yes",
          ]).pipe(
            Effect.provide(
              cliLayer(
                client,
                Layer.mergeAll(
                  NodeServices.layer,
                  NodeCrypto.layer,
                  recordingSpawner(executed),
                ),
              ),
            ),
            Effect.flip,
          );

          assert.containSubset(failure, { _tag: "BlueprintError" });
          assert.match(String(failure), /deno.*support.*docs/i);
          assert.deepStrictEqual(yield* fs.readDirectory(root), [
            "stack.effect.json",
          ]);
          assert.isEmpty(executed);
        }),
      ),
  );

  it.effect("reuses a moved dependency without another target flag", () =>
    withNodeServices(
      Effect.gen(function* () {
        const { run, directory: root, fs, path } = yield* catalogSourcesFixture;
        const server = path.join(root, "apps/$&/api");
        yield* fs.makeDirectory(server, { recursive: true });
        yield* fs.writeFileString(
          path.join(server, "package.json"),
          '{"name":"server-api"}',
        );
        yield* fs.writeFileString(
          path.join(root, "stack.effect.json"),
          JSON.stringify({
            name: "shop",
            runtime: { _tag: "bun" },
            catalogs: [{ name: "providers", url: urls.providers }],
          }),
        );

        yield* run([
          "add",
          "--root",
          root,
          "--target",
          "api/:api-web",
          "--yes",
        ]);

        assert.isTrue(yield* fs.exists(path.join(server, "server.txt")));
        assert.isFalse(yield* fs.exists(path.join(root, "apps/server-api")));
      }),
    ),
  );

  it.effect("fails instead of prompting when --yes has no --target", () =>
    withNodeServices(
      Effect.gen(function* () {
        const { runFailing, directory } = yield* catalogSourcesFixture;

        const rejected = yield* runFailing([
          "add",
          "--yes",
          "--dry-run",
          "--root",
          directory,
        ]);

        assert.include(String(rejected.error), "provide --target");
      }),
    ),
  );

  it.effect(
    "reports the occupied client directory and accepts a second client at an explicit nested path",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const { run, runFailing, directory, fs, path } =
            yield* catalogSourcesFixture;

          const root = path.join(directory, "two-clients");
          yield* run([
            "create",
            "two-clients",
            "--target",
            "client-react/",
            "--yes",
            "--no-git",
            "--root",
            directory,
          ]);
          const manifest = path.join(root, "apps/client/package.json");
          const original = yield* fs.readFileString(manifest);
          assert.include(original, '"name": "client-react"');

          const add = ["add", "--yes", "--root", root, "--target"];
          const rejected = yield* runFailing([...add, "client-foldkit/"]);
          assert.include(String(rejected.error), "apps/client");
          assert.include(String(rejected.error), "client-react");
          assert.strictEqual(yield* fs.readFileString(manifest), original);

          yield* run([...add, "client-foldkit/battle-app/frontend"]);

          const secondManifest = yield* fs.readFileString(
            path.join(root, "apps/battle-app/frontend/package.json"),
          );

          assert.include(
            secondManifest,
            '"name": "client-foldkit-battle-app-frontend"',
          );
        }),
      ),
    30_000,
  );

  it.effect(
    "installs Mermaid dependencies without resetting a customized docs dev script",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const { run, directory, fs, path } = yield* catalogSourcesFixture;
          yield* run([
            "create",
            "handbook",
            "--target",
            "docs/",
            "--yes",
            "--no-git",
            "--root",
            directory,
          ]);
          const root = path.join(directory, "handbook");
          const manifest = path.join(root, "apps/docs/package.json");
          const original = yield* fs.readFileString(manifest);
          yield* fs.writeFileString(
            manifest,
            original.replace("--port 5175", "--port 5180"),
          );
          yield* run([
            "add",
            "--target",
            "docs/:docs-mermaid",
            "--yes",
            "--root",
            root,
          ]);
          const contents = yield* fs.readFileString(manifest);
          assert.include(contents, "react-router dev --port 5180");
          assert.include(contents, '"mdx-mermaid":');
          assert.include(
            yield* fs.readFileString(
              path.join(root, "apps/docs/vite.config.ts"),
            ),
            "configureMdx(remarkGfm, mdxMermaid)",
          );
        }),
      ),
    30_000,
  );

  it.effect(
    "preserves customized docs starter files when reapplying the target with --yes",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const { run, directory, fs, path } = yield* catalogSourcesFixture;
          yield* run([
            "create",
            "handbook",
            "--target",
            "docs/",
            "--yes",
            "--no-git",
            "--root",
            directory,
          ]);
          const root = path.join(directory, "handbook");

          const edits = [
            ["apps/docs/app/components/callout.tsx", "// Custom callout"],
            ["apps/docs/app/content/index.mdx", "# Custom handbook"],
            ["apps/docs/.gitignore", "/drafts/"],
          ] as const;

          yield* Effect.forEach(edits, ([file, contents]) =>
            fs.writeFileString(path.join(root, file), contents),
          );
          yield* run(["add", "--target", "docs/", "--yes", "--root", root]);
          yield* Effect.forEach(edits, ([file, contents]) =>
            Effect.map(fs.readFileString(path.join(root, file)), (actual) =>
              assert.strictEqual(actual, contents),
            ),
          );
        }),
      ),
    30_000,
  );

  it.effect(
    "uses the catalog-default provider folder for prompts and flags",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const { run, directory, fs, path } = yield* catalogSourcesFixture;
          const root = path.join(directory, "shop");
          yield* fs.makeDirectory(path.join(root, "apps/server-api"), {
            recursive: true,
          });
          yield* fs.writeFileString(
            path.join(root, "apps/server-api/package.json"),
            '{"name":"server-api"}',
          );
          yield* fs.writeFileString(
            path.join(root, "stack.effect.json"),
            JSON.stringify({
              name: "shop",
              runtime: { _tag: "bun" },
              catalogs: [{ name: "providers", url: urls.providers }],
            }),
          );
          const add = ["add", "--root", root, "--dry-run"];

          const interactive = yield* run(add, {
            input: Effect.forEach(
              [
                TestTerminal.inputKey("enter"),
                TestTerminal.inputKey("enter"),
                TestTerminal.inputKey("down"),
                TestTerminal.inputKey("space"),
                TestTerminal.inputKey("down"),
                TestTerminal.inputKey("space"),
                TestTerminal.inputKey("enter"),
                TestTerminal.inputKey("enter"),
                TestTerminal.inputKey("enter"),
              ],
              (input) => input,
              { discard: true },
            ),
          });

          const named = yield* run(add, {
            input: Effect.forEach(
              [
                TestTerminal.inputKey("enter"),
                TestTerminal.inputText("svc"),
                TestTerminal.inputKey("enter"),
                TestTerminal.inputKey("down"),
                TestTerminal.inputKey("space"),
                TestTerminal.inputKey("enter"),
                TestTerminal.inputKey("right"),
                TestTerminal.inputKey("enter"), // Edit modules
                TestTerminal.inputKey("enter"), // Select the named target
                TestTerminal.inputKey("enter"), // Keep api-web
                TestTerminal.inputKey("enter"),
                TestTerminal.inputKey("enter"),
              ],
              (input) => input,
              { discard: true },
            ),
          });

          assert.include(named.stdout.join("\n"), "api/svc#api-web");
          assert.notInclude(named.stdout.join("\n"), "#api-default-child");

          const flags = yield* run([
            ...add,
            "--target",
            "api/:api-web,api-default-child",
          ]);

          for (const result of [interactive, flags]) {
            assert.include(result.stdout.join("\n"), "api/svc#api-web");
            assert.include(
              result.stdout.join("\n"),
              "api/svc#api-default-child",
            );
            assert.include(result.stdout.join("\n"), "server/api");
            assert.notInclude(result.stdout.join("\n"), "apps/api/");
          }
        }),
      ),
  );

  it.effect(
    "should offer providers for a capability that a selected module requires through a dependency",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const { run, directory, fs, path } = yield* catalogSourcesFixture;
          const root = path.join(directory, "shop");
          yield* fs.makeDirectory(root);
          yield* fs.writeFileString(
            path.join(root, "stack.effect.json"),
            JSON.stringify({
              name: "shop",
              runtime: { _tag: "bun" },
              catalogs: [{ name: "providers", url: urls.providers }],
            }),
          );

          const { stdout, terminalOutput } = yield* run(
            ["add", "--root", root, "--dry-run"],
            {
              input: Effect.forEach(
                [
                  TestTerminal.inputKey("enter"), // target kind: api
                  TestTerminal.inputText("svc"),
                  TestTerminal.inputKey("enter"),
                  TestTerminal.inputKey("space"), // module: api-todos
                  TestTerminal.inputKey("enter"),
                  TestTerminal.inputKey("enter"), // Confirm all
                  TestTerminal.inputKey("enter"), // provider: sql-sqlite
                  TestTerminal.inputKey("enter"), // Confirm all
                ],
                (input) => input,
                { discard: true },
              ),
            },
          );

          const prompts = terminalOutput.join("\n");
          assert.include(
            prompts,
            'Module "todo-repository" requires db-sql. Which provider should be added to package/db?',
          );
          assert.include(prompts, "sql-postgres");
          assert.include(stdout.join("\n"), "package/db#sql-sqlite");
        }),
      ),
    30_000,
  );

  it.effect(
    "should offer an official module only official capability providers",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const { run, directory, fs, path } = yield* catalogSourcesFixture;
          const root = path.join(directory, "shop");
          yield* fs.makeDirectory(root);
          yield* fs.writeFileString(
            path.join(root, "stack.effect.json"),
            JSON.stringify({
              name: "shop",
              runtime: { _tag: "bun" },
              catalogs: [
                { name: "official" },
                { name: "extra-sql", url: urls.extraSql },
              ],
            }),
          );

          const { terminalOutput } = yield* run(
            ["add", "--root", root, "--dry-run"],
            {
              input: Effect.forEach(
                [
                  TestTerminal.inputKey("left"), // target kind: package-db
                  TestTerminal.inputKey("enter"),
                  TestTerminal.inputText("db"),
                  TestTerminal.inputKey("enter"),
                  TestTerminal.inputKey("down"),
                  TestTerminal.inputKey("down"),
                  TestTerminal.inputKey("space"), // module: Todo Repository
                  TestTerminal.inputKey("enter"),
                  TestTerminal.inputKey("enter"), // Confirm all
                  TestTerminal.inputKey("enter"), // provider: SQLite
                  TestTerminal.inputKey("enter"), // Confirm all
                ],
                (input) => input,
                { discard: true },
              ),
            },
          );

          const providerPrompt = terminalOutput.filter((frame) =>
            frame.includes("Which provider should be added to package-db/db?"),
          );

          assert.isNotEmpty(providerPrompt);

          for (const frame of providerPrompt) {
            assert.include(frame, "SQLite Database");
            assert.notInclude(frame, "sql-extra");
          }
        }),
      ),
    30_000,
  );

  it.effect(
    "should offer only providers that every requester on a target can reference",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const { run, directory, fs, path } = yield* catalogSourcesFixture;
          const root = path.join(directory, "shop");
          yield* fs.makeDirectory(root);
          yield* fs.writeFileString(
            path.join(root, "stack.effect.json"),
            JSON.stringify({
              name: "shop",
              runtime: { _tag: "bun" },
              catalogs: [
                { name: "extra-sql", url: urls.extraSql },
                { name: "official" },
              ],
            }),
          );

          const { stdout, terminalOutput } = yield* run(
            ["add", "--root", root, "--dry-run"],
            {
              input: Effect.forEach(
                [
                  TestTerminal.inputKey("left"), // target kind: package-db
                  TestTerminal.inputKey("enter"),
                  TestTerminal.inputText("db"),
                  TestTerminal.inputKey("enter"),
                  TestTerminal.inputKey("down"),
                  TestTerminal.inputKey("space"), // module: sql-consumer
                  TestTerminal.inputKey("down"),
                  TestTerminal.inputKey("down"),
                  TestTerminal.inputKey("down"),
                  TestTerminal.inputKey("space"), // module: Todo Repository
                  TestTerminal.inputKey("enter"),
                  TestTerminal.inputKey("enter"), // Confirm all
                  TestTerminal.inputKey("enter"), // provider: SQLite
                  TestTerminal.inputKey("enter"), // Confirm all
                ],
                (input) => input,
                { discard: true },
              ),
            },
          );

          const providerPrompt = terminalOutput.filter((frame) =>
            frame.includes("Which provider should be added to package-db/db?"),
          );

          assert.isNotEmpty(providerPrompt);

          for (const frame of providerPrompt) {
            assert.include(frame, "SQLite Database");
            assert.notInclude(frame, "sql-extra");
          }

          assert.include(stdout.join("\n"), "package-db/db#sql-consumer");
          assert.include(stdout.join("\n"), "package-db/db#package-db-sqlite");
        }),
      ),
    30_000,
  );

  it.effect(
    "should ask the first requester in target order where a shared implied module goes",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const { run, directory, fs, path } = yield* catalogSourcesFixture;
          const root = path.join(directory, "shop");
          yield* fs.makeDirectory(root);
          yield* fs.writeFileString(
            path.join(root, "stack.effect.json"),
            JSON.stringify({
              name: "shop",
              runtime: { _tag: "bun" },
              catalogs: [{ name: "implications", url: urls.implications }],
            }),
          );

          const { terminalOutput } = yield* run(
            ["add", "--root", root, "--dry-run"],
            {
              input: Effect.forEach(
                [
                  TestTerminal.inputKey("enter"), // target kind: app
                  TestTerminal.inputText("shell"),
                  TestTerminal.inputKey("enter"),
                  TestTerminal.inputKey("space"), // module: origin
                  TestTerminal.inputKey("enter"),
                  TestTerminal.inputText("api"), // server for relay
                  TestTerminal.inputKey("enter"),
                  TestTerminal.inputText("web"), // client for client-base
                  TestTerminal.inputKey("enter"),
                  TestTerminal.inputText("lib"), // package for library
                  TestTerminal.inputKey("enter"),
                  TestTerminal.inputText("jobs"), // worker for job
                  TestTerminal.inputKey("enter"),
                  TestTerminal.inputKey("enter"), // Confirm all
                ],
                (input) => input,
                { discard: true },
              ),
            },
          );

          const output = terminalOutput.join("\n");

          assert.include(
            output,
            'Module "relay-client" requires a worker target',
          );
          assert.notInclude(
            output,
            'Module "library" requires a worker target',
          );
        }),
      ),
    30_000,
  );
});
