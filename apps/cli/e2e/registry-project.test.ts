// @effect-diagnostics nodeBuiltinImport:off
import { createServer } from "node:http";
import { NodeHttpServer, NodeServices } from "@effect/platform-node";
import { assert, describe, layer } from "@effect/vitest";
import { exportAuthorCatalog } from "@repo/catalog-author/service";
import { CatalogDocument } from "@repo/domain/Catalog";
import { Effect, FileSystem, Layer, Path, Schema } from "effect";
import { HttpServer, HttpServerResponse } from "effect/http";
import { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";
import { expectGeneratedCatalogLintPasses } from "./fixtures/generated-catalog-lint";
import { CLI, type CommandResult, spawnCommand } from "./harness";

/**
 * Acceptance test for the registry project the author catalog generates.
 *
 * The project must work from a clean directory outside this checkout. Its
 * dependencies point at packed tarballs of the current author package and CLI,
 * so the test exercises this commit rather than the last release.
 */

const repositoryRoot = new URL("../../../", import.meta.url).pathname;
const registry = "reg/apps/catalog-registry";
const catalogFile = `${registry}/dist/registry/v1/catalog.json`;

const expectExit =
  (label: string, code = 0) =>
  (result: CommandResult) =>
    result.exitCode === code
      ? Effect.succeed(result)
      : Effect.die(
          new Error(
            `${label}: expected exit ${code}, got ${result.exitCode}\n${result.stdout.slice(-2000)}\n${result.stderr.slice(-2000)}`,
          ),
        );

const Dependencies = Schema.Record(Schema.String, Schema.String);

const PackageManifest = Schema.fromJsonString(
  Schema.StructWithRest(
    Schema.Struct({
      dependencies: Dependencies,
      devDependencies: Dependencies,
    }),
    [Schema.Record(Schema.String, Schema.Unknown)],
  ),
);

const PackResult = Schema.fromJsonString(
  Schema.Array(Schema.Struct({ filename: Schema.String })),
);

/** Serve the author catalog on a free loopback port for this scope. */
const serveAuthorCatalog = Effect.gen(function* () {
  const json = yield* exportAuthorCatalog.pipe(Effect.orDie);
  yield* HttpServer.serveEffect(
    Effect.succeed(
      HttpServerResponse.text(json, { contentType: "application/json" }),
    ),
  );

  return yield* HttpServer.addressFormattedWith((address) =>
    Effect.succeed(`${address}/registry/v1/author.json`),
  );
});

const LoopbackServer = NodeHttpServer.layer(createServer, {
  host: "127.0.0.1",
  port: 0,
}).pipe(Layer.orDie);

describe("registry project", () => {
  layer(Layer.mergeAll(CLI.layer, LoopbackServer, NodeServices.layer))(
    "layer",
    (it) => {
      it.effect(
        "installs, validates, builds deterministically, and previews a module",
        () =>
          Effect.gen(function* () {
            const cli = yield* CLI;
            const fs = yield* FileSystem.FileSystem;
            const path = yield* Path.Path;
            const spawner = yield* ChildProcessSpawner;
            const url = yield* serveAuthorCatalog;
            const tarballs = path.join(cli.workdir, "tarballs");
            yield* fs.makeDirectory(tarballs).pipe(Effect.orDie);

            /** Build a workspace package and pack it outside the checkout. */
            const pack = Effect.fnUntraced(function* (
              workspace: string,
              publishDirectory = ".",
            ) {
              const cwd = path.join(repositoryRoot, workspace);

              const exec = (...args: ReadonlyArray<string>) =>
                spawnCommand(spawner, args, cwd, tarballs).pipe(
                  Effect.flatMap(expectExit(`${workspace}: ${args.join(" ")}`)),
                );

              yield* exec("bun", "run", "build");

              const { stdout } = yield* exec(
                "npm",
                "pack",
                publishDirectory,
                "--json",
                "--pack-destination",
                tarballs,
              );

              const [packed] = yield* Schema.decodeEffect(PackResult)(
                stdout,
              ).pipe(Effect.orDie);

              assert.isDefined(packed);

              return path.join(tarballs, packed.filename);
            });

            const author = yield* pack("packages/author", "./dist");
            const stackEffect = yield* pack("apps/cli");

            yield* cli
              .run(
                "create",
                "reg",
                "--root",
                cli.workdir,
                "--catalog",
                "official",
                "--catalog",
                `author=${url}`,
                "--target",
                "catalog/",
                "--yes",
                "--no-git",
              )
              .pipe(Effect.flatMap(expectExit("create registry project")));
            yield* cli.expectFileExists(`${registry}/catalog/starter.ts`);
            yield* cli.expectFileContaining(
              "reg/stack.effect.json",
              `"url": "${url}"`,
            );

            yield* cli.withinProject("reg", function* (project) {
              yield* expectGeneratedCatalogLintPasses(project);

              const read = (file: string) =>
                fs
                  .readFileString(path.join(cli.workdir, file))
                  .pipe(Effect.orDie);

              const script = (code: number, ...args: ReadonlyArray<string>) =>
                project
                  .exec("bun", "run", "--cwd", "apps/catalog-registry", ...args)
                  .pipe(Effect.flatMap(expectExit(args.join(" "), code)));

              const build = Effect.andThen(
                script(0, "build"),
                read(catalogFile),
              );

              const manifest = yield* read(`${registry}/package.json`).pipe(
                Effect.flatMap(Schema.decodeEffect(PackageManifest)),
                Effect.orDie,
              );

              assert.isString(manifest.dependencies["@stack-effect/author"]);
              assert.isString(manifest.devDependencies["stack-effect"]);

              const local = yield* Schema.encodeEffect(PackageManifest)({
                ...manifest,
                dependencies: {
                  ...manifest.dependencies,
                  "@stack-effect/author": `file:${author}`,
                },
                devDependencies: {
                  ...manifest.devDependencies,
                  "stack-effect": `file:${stackEffect}`,
                },
              }).pipe(Effect.orDie);

              yield* project.writeFile(
                "apps/catalog-registry/package.json",
                local,
              );
              yield* project.expectInstallSucceeds();

              // Run the checks that Finalize skips without catalog trust.
              yield* project.expectLintPasses();
              yield* project.expectCommandSucceeds("Format", "bun", "format");
              yield* project.expectFormatPasses();
              yield* project.expectTypeCheckPasses();
              const validate = yield* script(0, "validate");
              assert.include(validate.stdout, "Catalog reg is valid");

              // Templates are embedded byte for byte, so a format run must leave
              // an author's unformatted template, and the document, unchanged.
              const greeting =
                "apps/catalog-registry/templates/app-greeting/src/greeting.ts";

              const unformatted =
                'export const greeting = "Hello from a Stack Effect catalog"\nconst  spacing = {a:1}\n// ref: ${{ github.ref }}\n';

              yield* project.writeFile(greeting, unformatted);
              const first = yield* build;

              const direct = yield* script(
                0,
                "stack-effect",
                "catalog",
                "build",
                "catalog/index.ts",
              );

              assert.strictEqual(direct.stdout, first);

              yield* project.expectCommandSucceeds("Format", "bun", "format");
              assert.strictEqual(yield* read(`reg/${greeting}`), unformatted);
              assert.strictEqual(yield* build, first);
              assert.include(first, "const  spacing = {a:1}");

              // A v1 standalone document with real tokens and no official source.
              const document = yield* Schema.decodeEffect(
                Schema.fromJsonString(CatalogDocument),
              )(first).pipe(Effect.orDie);

              assert.strictEqual(document.formatVersion, 1);
              assert.strictEqual(document.catalogId, "reg");
              assert.isUndefined(document.requires);
              assert.deepStrictEqual(
                document.targets.map((target) => target.kind),
                ["workspace", "app"],
              );
              assert.deepStrictEqual(
                document.modules.map((module) => module.id),
                ["app-greeting"],
              );
              assert.include(
                first,
                `"path":"{{stack:targetPath}}/src/greeting.ts"`,
              );
              assert.include(first, '\\"name\\": \\"{{stack:packageName}}\\"');

              const preview = yield* script(0, "preview", "app/:app-greeting");
              assert.include(preview.stdout, "apps/app-demo/src/greeting.ts");
              assert.include(preview.stdout, '"name": "app-demo"');
              assert.include(
                preview.stdout,
                "Hello from a Stack Effect catalog",
              );
              assert.include(preview.stdout, "${{ github.ref }}");

              // Editing a template changes the document and the preview.
              yield* project.writeFile(
                "apps/catalog-registry/templates/app-greeting/src/greeting.ts",
                'export const greeting = "Edited greeting";\n',
              );
              assert.include(yield* build, "Edited greeting");

              const edited = yield* script(
                0,
                "preview",
                "app/web:app-greeting",
              );

              assert.include(edited.stdout, "apps/web/src/greeting.ts");
              assert.include(edited.stdout, '"name": "app-web"');
              assert.include(edited.stdout, "Edited greeting");

              // An invalid definition fails with the source that caused it.
              yield* project.writeFile(
                "apps/catalog-registry/catalog/starter.ts",
                (yield* read(`${registry}/catalog/starter.ts`)).replace(
                  "on: [App]",
                  'on: ["ap"]',
                ),
              );
              const invalid = yield* script(1, "validate");
              assert.match(
                invalid.stderr,
                /catalog\/starter\.ts:\d+:\d+: Module app-greeting references unpublished Target ap/,
              );

              // Older registries used named exports. Their scripts and entry must
              // keep working together when the same target is requested again.
              const legacy = {
                "catalog/starter.ts":
                  'export const starterModules = ["app-greeting"];',
                "catalog/index.ts": `import { starterModules } from "./starter.ts";
export const catalog = { modules: starterModules };`,
                "scripts/validate.ts": `import { catalog } from "../catalog/index.ts";
console.log(catalog.modules.join(","));`,
              };

              for (const [file, source] of Object.entries(legacy)) {
                yield* project.writeFile(
                  `apps/catalog-registry/${file}`,
                  source,
                );
              }

              yield* cli
                .run(
                  "add",
                  "--root",
                  path.join(cli.workdir, "reg"),
                  "--target",
                  "catalog/",
                  "--yes",
                )
                .pipe(
                  Effect.flatMap(expectExit("re-add an existing registry")),
                );
              assert.strictEqual(
                (yield* script(0, "validate")).stdout.trim(),
                "app-greeting",
              );
              assert.include(yield* read(`reg/${greeting}`), "Edited greeting");
            });
          }),
        { timeout: 600_000 },
      );
    },
  );
});
