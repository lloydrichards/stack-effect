// @effect-diagnostics nodeBuiltinImport:off
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";
import { NodeHttpServer, NodeServices } from "@effect/platform-node";
import { assert, beforeAll, it } from "@effect/vitest";
import { CatalogDocument } from "@repo/domain/Catalog";
import { DefinitionProvenance } from "@stack-effect/author/Build";
import { Effect, FileSystem, Layer, Schema, Stream } from "effect";
import { HttpServer, HttpServerResponse } from "effect/http";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

const cliDir = fileURLToPath(new URL("../", import.meta.url));
const binary = fileURLToPath(new URL("../dist/index.js", import.meta.url));

const fixtures = new URL(
  "../../../packages/author/test/fixtures/",
  import.meta.url,
);

// The staged npm manifest resolves the fixtures' self-import to the published JS on both hosts.
const fixtureProject = Effect.fnUntraced(function* (name: "vite" | "greeting") {
  const fs = yield* FileSystem.FileSystem;

  const project = yield* fs.makeTempDirectoryScoped({
    directory: fileURLToPath(new URL("../../dist/", fixtures)),
    prefix: "cli-fixture-",
  });

  yield* fs.copy(fileURLToPath(new URL(name, fixtures)), project);
  const cwd = yield* fs.makeTempDirectoryScoped();

  return { cwd, project };
});

const run = Effect.fnUntraced(function* (
  cwd: string,
  runtime: string,
  ...args: ReadonlyArray<string>
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  const process = yield* spawner.spawn(
    ChildProcess.make(runtime, args, {
      cwd,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    }),
  );

  const [stdout, stderr, code] = yield* Effect.all(
    [
      Stream.mkString(Stream.decodeText(process.stdout)),
      Stream.mkString(Stream.decodeText(process.stderr)),
      process.exitCode,
    ],
    { concurrency: "unbounded" },
  );

  return { stdout, stderr, code };
}, Effect.scoped);

const platform = NodeHttpServer.layer(createServer, {
  host: "127.0.0.1",
  port: 0,
}).pipe(Layer.provideMerge(NodeServices.layer));

beforeAll(() =>
  Effect.runPromise(
    Effect.gen(function* () {
      // Exercise the distribution executable under each host, including its module loader.
      const bundle = yield* run(cliDir, "bun", "run", "build");
      assert.equal(bundle.code, 0, bundle.stderr);
      const authorDir = fileURLToPath(new URL("../../", fixtures));
      const author = yield* run(authorDir, "bun", "run", "build");
      assert.equal(author.code, 0, author.stderr);
    }).pipe(Effect.provide(NodeServices.layer)),
  ),
);

it.effect(
  "builds the Vite entry with identical JSON and provenance on Node and Bun",
  Effect.fnUntraced(
    function* () {
      const { cwd, project } = yield* fixtureProject("vite");
      const vite = project + "/src/registry.ts";

      const runOnBoth = Effect.fnUntraced(function* (
        ...args: ReadonlyArray<string>
      ) {
        const node = yield* run(cwd, "node", ...args);
        assert.equal(node.code, 0, node.stderr);
        const bun = yield* run(cwd, "bun", ...args);
        assert.equal(bun.code, 0, bun.stderr);
        assert.equal(bun.stdout, node.stdout);

        return node.stdout;
      });

      const json = yield* runOnBoth(binary, "catalog", "build", vite);

      const viteDocument = yield* Schema.decodeEffect(
        Schema.fromJsonString(CatalogDocument),
      )(json);

      assert.deepEqual(
        viteDocument.modules.map((m) => m.id),
        ["config-typescript-vite"],
      );

      const report = yield* runOnBoth(project + "/inspect.ts");

      const provenance = yield* Schema.decodeEffect(
        Schema.fromJsonString(Schema.Array(DefinitionProvenance)),
      )(report);

      assert.deepInclude(provenance, {
        subject: { _tag: "module", id: "config-typescript-vite" },
        source: "src/Vite.ts",
        templates: [
          {
            contribution: 0,
            field: "contents",
            contributionPath: "packages/config-typescript/vite.json",
            template: "presets/vite.json",
          },
        ],
      });
    },
    Effect.scoped,
    Effect.provide(NodeServices.layer),
  ),
);

it.effect(
  "keeps publisher logs and build failures on stderr",
  Effect.fnUntraced(
    function* () {
      const fs = yield* FileSystem.FileSystem;
      const { project } = yield* fixtureProject("greeting");
      yield* fs.writeFileString(
        project + "/invalid.ts",
        [
          'import { Effect } from "effect"',
          'export default Effect.logInfo("Rendering Greeting").pipe(Effect.andThen(Effect.fail("Invalid greeting")))',
        ].join("\n"),
      );

      const result = yield* run(
        project,
        "node",
        binary,
        "catalog",
        "build",
        "invalid.ts",
      );

      assert.notEqual(result.code, 0);
      assert.equal(result.stdout, "");
      assert.include(result.stderr, "Rendering Greeting");
      assert.include(result.stderr, "Invalid greeting");
      assert.include(result.stderr, "invalid.ts");
    },
    Effect.scoped,
    Effect.provide(NodeServices.layer),
  ),
);

// Each created file in the dry-run panel starts with "+ <path>".
const previewBodies = (stdout: string, path: string) => {
  const panel =
    stripVTControlCharacters(stdout)
      .split("Generated Files")[1]
      ?.split("╰")[0] ?? "";

  const blocks = panel
    .split("\n")
    .map((line) => line.replaceAll("│", "").trim())
    .filter(Boolean)
    .join("\n")
    .split(/^(?=[+~] )/m);

  const header = `+ ${path}\n`;

  return blocks
    .filter((block) => block.startsWith(header))
    .map((block) => block.slice(header.length).trimEnd());
};

const publishGreetingEntry = Effect.fnUntraced(function* (entry: string) {
  const { cwd, project } = yield* fixtureProject("greeting");

  const catalog = yield* run(
    project,
    "node",
    binary,
    "catalog",
    "build",
    entry,
  );

  assert.equal(catalog.code, 0, catalog.stderr);
  yield* HttpServer.serveEffect(
    Effect.succeed(
      HttpServerResponse.text(catalog.stdout, {
        contentType: "application/json",
      }),
    ),
  );

  const source = yield* HttpServer.addressFormattedWith((url) =>
    Effect.succeed(`mine=${url}/catalog.json`),
  );

  return { cwd, source };
});

it.effect(
  "previews the greeting for all three runtimes from one published document",
  Effect.fnUntraced(
    function* () {
      const { cwd, source } = yield* publishGreetingEntry("registry.ts");

      for (const [runtime, command] of [
        ["bun", "bun"],
        ["node", "node"],
        ["deno", "deno run"],
      ] as const) {
        const preview = yield* run(
          cwd,
          "node",
          binary,
          "create",
          "hello",
          "--catalog",
          source,
          "--target",
          "app/demo:app-greeting",
          "--runtime",
          runtime,
          "--dry-run",
          "--show-files",
          "--yes",
        );

        assert.equal(preview.code, 0, preview.stderr);
        assert.deepEqual(
          previewBodies(preview.stdout, "apps/demo/src/hello.ts"),
          ['console.log("Hello from hello!");'],
        );
        assert.deepEqual(previewBodies(preview.stdout, "apps/demo/RUN.md"), [
          `From the app directory in hello, run \`${command} src/hello.ts\`.`,
        ]);

        const bunOnly = runtime === "bun";
        assert.deepEqual(
          previewBodies(preview.stdout, "apps/demo/bunfig.toml"),
          bunOnly ? ["[run]\nbun = true"] : [],
        );

        const [manifest] = previewBodies(
          preview.stdout,
          "apps/demo/package.json",
        );

        assert.isDefined(manifest);

        const { scripts } = yield* Schema.decodeEffect(
          Schema.fromJsonString(
            Schema.Struct({
              scripts: Schema.optionalKey(
                Schema.Record(Schema.String, Schema.String),
              ),
            }),
          ),
        )(manifest);

        assert.equal(
          scripts?.["dev"],
          bunOnly ? "bun --watch src/hello.ts" : undefined,
        );
      }
    },
    Effect.scoped,
    Effect.provide(platform),
  ),
);

it.effect(
  "uses the bound server package in each reader and generates one file per connected client",
  Effect.fnUntraced(
    function* () {
      const { cwd, source } = yield* publishGreetingEntry("roles.ts");

      const binding =
        '{"owner":{"kind":"app","name":"shop"},"moduleId":"reader","role":"backend","target":{"kind":"server","name":"billing"}}';

      for (const [expected, flags] of [
        ["api", []],
        ["billing", ["--bind-target", binding]],
      ] as const) {
        const preview = yield* run(
          cwd,
          "node",
          binary,
          "create",
          "demo",
          "--catalog",
          source,
          "--target",
          "app/shop:reader",
          "--target",
          "app/admin:reader",
          "--runtime",
          "bun",
          ...flags,
          "--dry-run",
          "--show-files",
          "--yes",
        );

        assert.equal(preview.code, 0, preview.stderr);
        assert.deepEqual(
          previewBodies(preview.stdout, "apps/shop/backend.txt"),
          [`Connect to server-${expected}.`],
        );

        assert.deepEqual(
          previewBodies(preview.stdout, `apps/${expected}/clients/Shop.txt`),
          ["app-shop"],
        );
        assert.deepEqual(
          previewBodies(preview.stdout, "apps/api/clients/Admin.txt"),
          ["app-admin"],
        );

        if (expected === "billing") {
          assert.deepEqual(
            previewBodies(preview.stdout, "apps/api/clients/Shop.txt"),
            [],
          );
          assert.deepEqual(
            previewBodies(preview.stdout, "apps/billing/clients/Admin.txt"),
            [],
          );
        }

        const [manifest] = previewBodies(
          preview.stdout,
          "apps/shop/package.json",
        );

        assert.isDefined(manifest);

        const { dependencies } = yield* Schema.decodeEffect(
          Schema.fromJsonString(
            Schema.Struct({
              dependencies: Schema.Record(Schema.String, Schema.String),
            }),
          ),
        )(manifest);

        assert.deepEqual(dependencies, {
          [`server-${expected}`]: "workspace:*",
        });
      }
    },
    Effect.scoped,
    Effect.provide(platform),
  ),
);

it.effect(
  "uses the catalog lint default only for a matching runtime with no explicit choice",
  Effect.fnUntraced(
    function* () {
      const { cwd, source } = yield* publishGreetingEntry("tools.ts");

      for (const [command, runtime, flags, selected] of [
        ["init", "bun", [], "oxlint"],
        ["create", "bun", [], "oxlint"],
        ["create", "bun", ["--lint", "biome"], "biome"],
        ["create", "bun", ["--lint", ""], undefined],
        ["create", "node", [], undefined],
      ] as const) {
        const preview = yield* run(
          cwd,
          "node",
          binary,
          command,
          "demo",
          "--catalog",
          source,

          ...(command === "create" ? ["--target", "app/demo"] : []),
          "--runtime",
          runtime,
          ...flags,
          "--dry-run",
          "--show-files",
          "--yes",
        );

        assert.equal(preview.code, 0, preview.stderr);
        assert.deepEqual(
          previewBodies(preview.stdout, ".oxlintrc.json"),
          selected === "oxlint" ? ["{}"] : [],
        );
        assert.deepEqual(
          previewBodies(preview.stdout, "biome.json"),
          selected === "biome" ? ["{}"] : [],
        );
      }
    },
    Effect.scoped,
    Effect.provide(platform),
  ),
);
