// The capture tests construct a Windows Path service from Node's win32 implementation.
// @effect-diagnostics nodeBuiltinImport:off

import nodePath from "node:path";
import { MemoryFileSystem } from "@effect-vfs/memory";
import * as BrowserCrypto from "@effect/platform-browser/BrowserCrypto";
import { assert, describe, it } from "@effect/vitest";
import {
  OfficialCatalogLayer,
  officialCatalogLayerWith,
} from "@repo/catalog-official/service";
import { CatalogReader } from "@repo/catalog/Catalog";
import { ApplyResult } from "@repo/domain/Apply";
import {
  type ModuleDefinition,
  ModuleId,
  TargetIdentity,
  TargetKind,
} from "@repo/domain/Catalog";
import { Plan, RepositoryPath } from "@repo/domain/Plan";
import { StackConfig } from "@repo/domain/StackConfig";
import { Applier, RecipePreviewer } from "@repo/scaffold/Apply";
import { BlueprintResolver } from "@repo/scaffold/Blueprint";
import { Planner } from "@repo/scaffold/Plan";
import {
  Effect,
  FileSystem,
  Layer,
  Order,
  Path,
  PlatformError,
  Predicate,
  Schema,
} from "effect";
import {
  app,
  apply,
  capture,
  config,
  decideAll,
  exists,
  module,
  nestedStruct,
  paths,
  pipelineLayer,
  plan,
  platform,
  ProviderCatalogLayer,
  readFile,
  repositoryRoot,
  selected,
  selection,
  target,
  TestCatalogLayer,
  testPipeline,
  withFault,
  writeFiles,
} from "./fixtures/scaffold";

describe("Applier", () => {
  const tsconfig = "packages/app/tsconfig.json";
  const manifest = "packages/app/package.json";
  const appFile = "packages/app/src/App.tsx";
  const optionsFile = "packages/app/src/Options.ts";

  const decodeJson = Schema.decodeUnknownSync(
    Schema.fromJsonString(Schema.Json),
  );

  /** Plans and applies a selection, failing on any conflict or failed write. */
  const planAndApply = Effect.fnUntraced(function* (
    ...modules: ReadonlyArray<string>
  ) {
    const planned = yield* plan(app(...modules));
    assert.deepStrictEqual(planned.conflicts, []);
    const result = yield* apply(planned);
    assert.deepStrictEqual(result.failed, []);

    return result;
  });

  const count = (contents: string, pattern: RegExp) =>
    contents.match(pattern)?.length ?? 0;

  const entryPoint = "packages/app/src/index.ts";

  /** Toolkit modules that import from package subpath exports, as the official MCP catalog does. */
  const toolkitModule = (name: string) =>
    module(`${name.toLowerCase()}-toolkit`, "package", {
      contributions: [
        {
          _tag: "ts-call-arg",
          path: "{{stack:targetPath}}/src/index.ts",
          targetVariable: "McpCapabilities",
          functionName: "Layer.mergeAll",
          argument: `McpServer.toolkit(${name}Toolkit).pipe(Layer.provide(${name}ToolkitHandlers))`,
          import: {
            moduleSpecifier: `@repo/ai/${name}Toolkit`,
            namedImports: [`${name}Toolkit`, `${name}ToolkitHandlers`],
          },
        },
      ],
    });

  const toolkitPipeline = pipelineLayer(
    CatalogReader.fromFragments([
      {
        targets: [target("package")],
        modules: [toolkitModule("Math"), toolkitModule("DateTime")],
      },
    ]),
  );

  /** Local names bound by each import clause, in file order. */
  const importedNames = (contents: string) =>
    Array.from(contents.matchAll(/import\s*\{([^}]*)\}\s*from/g)).flatMap(
      ([, names = ""]) =>
        names
          .split(",")
          .map(
            (name) =>
              name
                .trim()
                .split(/\s+as\s+/)
                .at(-1) ?? "",
          )
          .filter((name) => name !== ""),
    );

  it.effect("should write every created file and report its path", () =>
    Effect.gen(function* () {
      yield* writeFiles({});
      const result = yield* apply(yield* plan(app("api", "pair")));

      assert.deepStrictEqual(
        result.created,
        paths(
          "packages/app/src/Api.ts",
          "packages/app/src/a.txt",
          "packages/app/src/b.txt",
        ),
      );
      assert.deepStrictEqual(result.failed, []);
      assert.strictEqual(yield* readFile("packages/app/src/b.txt"), "B\n");
    }).pipe(Effect.provide(testPipeline)),
  );

  it.effect("should write a package.json entry named __proto__", () =>
    Effect.gen(function* () {
      yield* writeFiles({ [manifest]: '{ "name": "@repo/app" }\n' });
      yield* planAndApply("proto-script");

      const { scripts } = JSON.parse(yield* readFile(manifest));

      assert.isTrue(Object.hasOwn(scripts, "__proto__"));
      assert.strictEqual(scripts["__proto__"], "node proto.js");
    }).pipe(Effect.provide(testPipeline)),
  );

  it.effect("should skip every path when the repository already matches", () =>
    Effect.gen(function* () {
      yield* writeFiles({});
      yield* apply(yield* plan(app("api")));

      const result = yield* apply(yield* plan(app("api")));

      assert.deepStrictEqual(result.created, []);
      assert.deepStrictEqual(result.modified, []);
      assert.deepStrictEqual(result.skipped, paths("packages/app/src/Api.ts"));
    }).pipe(Effect.provide(testPipeline)),
  );

  it.effect(
    "should report sorted skipped paths without republishing unchanged composition",
    () =>
      Effect.gen(function* () {
        const formatted =
          '{\n  "name": "@repo/app",\n  "scripts": {\n    "dev": "vite"\n  }\n}\n';

        yield* writeFiles({
          [manifest]: formatted,
          "packages/app/src/a.txt": "A\n",
          "packages/app/src/b.txt": "B\n",
        });
        const planned = yield* plan(app("manifest", "pair"));
        // The manifest already has the script, so Plan expects no write.
        assert.strictEqual(
          planned.outcomes.find((outcome) => outcome.path === manifest)
            ?.classification,
          "unchanged",
        );

        const deniedPublication = yield* withFault({
          method: "rename",
          path: `${repositoryRoot}/${manifest}`,
        });

        const result = yield* deniedPublication.provide(apply(planned));

        assert.deepStrictEqual(result.failed, []);
        assert.deepStrictEqual(result.modified, []);
        assert.deepStrictEqual(
          result.skipped,
          paths(manifest, "packages/app/src/a.txt", "packages/app/src/b.txt"),
        );
        assert.strictEqual(yield* readFile(manifest), formatted);
      }).pipe(Effect.provide(testPipeline)),
  );

  it.effect(
    "should compose changes onto the existing manifest and preserve user fields",
    () =>
      Effect.gen(function* () {
        const existing =
          '{"name":"@repo/app","private":true,"scripts":{"build":"vite build"}}';

        yield* writeFiles({ [manifest]: existing });
        const planned = yield* plan(app("manifest"));

        const result = yield* apply(planned);

        assert.deepStrictEqual(result.failed, []);
        assert.deepStrictEqual(result.modified, paths(manifest));
        assert.deepStrictEqual(decodeJson(yield* readFile(manifest)), {
          name: "@repo/app",
          private: true,
          scripts: { build: "vite build", dev: "vite" },
        });
      }).pipe(Effect.provide(testPipeline)),
  );

  it.effect(
    "should create a root manifest from a composition with no existing file or seed",
    () =>
      Effect.gen(function* () {
        yield* writeFiles({});

        const planned = yield* plan(
          selection(selected("workspace", "project", "root-scripts")),
        );

        const result = yield* apply(planned);

        assert.deepStrictEqual(result.failed, []);
        assert.include(result.created, RepositoryPath.make("package.json"));
        assert.deepStrictEqual(decodeJson(yield* readFile("package.json")), {
          scripts: { dev: "vite" },
        });
      }).pipe(Effect.provide(testPipeline)),
  );

  for (const { decision, contents, status } of [
    { decision: "skip", contents: "{}\n", status: "skipped" },
    {
      decision: "override",
      contents: '{ "extends": "../../tsconfig.base.json" }\n',
      status: "modified",
    },
  ] as const) {
    it.effect(`should honor a ${decision} decision for a conflict`, () =>
      Effect.gen(function* () {
        yield* writeFiles({ [tsconfig]: "{}\n" });
        const planned = yield* plan(app("tsconfig"));

        const result = yield* apply(planned, decideAll(planned, decision));

        assert.deepStrictEqual(result[status], paths(tsconfig));
        assert.strictEqual(yield* readFile(tsconfig), contents);
      }).pipe(Effect.provide(testPipeline)),
    );
  }

  it.effect(
    "should reject a plain Apply intent missing a conflict decision",
    () =>
      Effect.gen(function* () {
        const original = "{}\n";
        yield* writeFiles({ [tsconfig]: original });
        const planned = yield* plan(app("tsconfig"));
        assert.isTrue(planned.conflicts.some(({ path }) => path === tsconfig));
        const applier = yield* Applier;

        const exit = yield* Effect.exit(
          applier.apply({
            // @ts-expect-error Exercise runtime validation with an intent that bypasses construction.
            // oxlint-disable-next-line effecttsgo/schema-class-object-literal -- Pass the invalid intent to Applier so its boundary validation runs.
            apply: { plan: planned, decisions: [] },
            repositoryRoot,
          }),
        );

        assert.strictEqual(exit._tag, "Failure");
        assert.strictEqual(yield* readFile(tsconfig), original);
      }).pipe(Effect.provide(testPipeline)),
  );

  for (const { name, modules, path, contents, identifier } of [
    {
      name: "a call target is missing",
      modules: ["command", "pair"],
      path: "packages/app/src/main.ts",
      contents: "export const x = 1;\n",
      identifier: "Command.withSubcommands",
    },
    {
      name: "a JSX slot marker is missing",
      modules: ["card-slot", "pair"],
      path: appFile,
      contents: "export const App = () => <main />;\n",
      identifier: "@slot:components",
    },
    ...[
      [
        "a later spread can replace the object field",
        "input: Schema.Number, ...localFields",
      ],
      [
        "a computed key can replace the object field",
        "input: Schema.Number, [localKey]: localValue",
      ],
    ].map(([name, fields]) => ({
      name,
      modules: ["options-field", "pair"],
      path: optionsFile,
      contents: `const Options = Schema.Struct({ ${fields} });\n`,
      identifier: "Options.input",
    })),
    {
      name: "a manifest section is not an object",
      modules: ["scripts", "pair"],
      path: manifest,
      contents: '{"name":"@repo/app","scripts":"vite dev"}',
      identifier: '"scripts"',
    },
  ]) {
    it.effect(`should fail before writing when ${name}`, () =>
      Effect.gen(function* () {
        yield* writeFiles({ [path]: contents });
        const planned = yield* plan(app(...modules));

        const failure = yield* Effect.flip(
          apply(planned, decideAll(planned, "override")),
        );

        assert.strictEqual(failure._tag, "ApplyError");
        assert.include(failure.message, identifier);
        assert.strictEqual(yield* readFile(path), contents);
        assert.isFalse(yield* exists("packages/app/src/a.txt"));
      }).pipe(Effect.provide(testPipeline)),
    );
  }

  it.effect(
    "should fail before writing when a file to compose cannot be read",
    () =>
      Effect.gen(function* () {
        const existing =
          "export const App = () => <>\n{/* @slot:components */}\n</>;\n";

        yield* writeFiles({ [appFile]: existing });
        const planned = yield* plan(app("api", "card-slot"));

        // The first read checks the slot file against the Plan baseline.
        const fault = yield* withFault({
          method: "readFile",
          path: `${repositoryRoot}/${appFile}`,
          skip: 1,
        });

        const failure = yield* Effect.flip(fault.provide(apply(planned)));

        assert.isTrue(yield* fault.fired);
        assert.strictEqual(failure._tag, "ApplyError");
        assert.include(failure.message, appFile);
        assert.isFalse(yield* exists("packages/app/src/Api.ts"));
        assert.strictEqual(yield* readFile(appFile), existing);
      }).pipe(Effect.provide(testPipeline)),
  );

  it.effect(
    "should record a failed write and continue below a newly created directory",
    () =>
      Effect.gen(function* () {
        yield* writeFiles({});
        const planned = yield* plan(app("pair"));

        const fault = yield* withFault({
          method: "link",
          path: `${repositoryRoot}/packages/app/src/a.txt`,
        });

        const result = yield* fault.provide(apply(planned));

        assert.isTrue(yield* fault.fired);
        assert.deepStrictEqual(result.created, paths("packages/app/src/b.txt"));
        assert.deepStrictEqual(
          result.failed.map((entry) => entry.path),
          ["packages/app/src/a.txt"],
        );
        assert.isTrue(
          result.failed[0]?.causes.some((cause) =>
            cause.includes("injected fault"),
          ),
        );
        assert.isFalse(yield* exists("packages/app/src/a.txt"));
        assert.strictEqual(yield* readFile("packages/app/src/b.txt"), "B\n");
      }).pipe(Effect.provide(testPipeline)),
  );

  it.effect("should keep the mode of an overridden executable file", () =>
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const script = "packages/app/src/a.txt";
      yield* writeFiles({ [script]: "local content\n" });
      yield* files.chmod(`${repositoryRoot}/${script}`, 0o755);
      const planned = yield* plan(app("pair"));

      const result = yield* apply(planned, decideAll(planned, "override"));

      assert.deepStrictEqual(result.modified, paths(script));
      assert.strictEqual(yield* readFile(script), "A\n");
      assert.strictEqual(
        (yield* files.stat(`${repositoryRoot}/${script}`)).mode & 0o777,
        0o755,
      );
    }).pipe(Effect.provide(testPipeline)),
  );

  it.effect("should not replace a file created after verification", () =>
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const raced = "packages/app/src/a.txt";
      yield* writeFiles({});
      const planned = yield* plan(app("pair"));

      const fault = yield* withFault({
        method: "link",
        path: `${repositoryRoot}/${raced}`,
        before: writeFiles({ [raced]: "competing content" }).pipe(
          Effect.provideService(FileSystem.FileSystem, files),
        ),
      });

      const result = yield* fault.provide(apply(planned));

      assert.isTrue(yield* fault.fired);
      assert.deepStrictEqual(
        result.failed.map(({ path }) => path),
        [raced],
      );
      assert.deepStrictEqual(result.created, paths("packages/app/src/b.txt"));
      assert.strictEqual(yield* readFile(raced), "competing content");
      assert.sameMembers(
        yield* files.readDirectory(`${repositoryRoot}/packages/app/src`),
        ["a.txt", "b.txt"],
      );
    }).pipe(Effect.provide(testPipeline)),
  );

  it.effect(
    "should report staging left after a create and keep the landed file",
    () =>
      Effect.gen(function* () {
        const files = yield* FileSystem.FileSystem;
        const landed = "packages/app/src/a.txt";
        yield* writeFiles({});
        const planned = yield* plan(app("pair"));
        let stage: string | undefined;

        const link: FileSystem.FileSystem["link"] = (from, to) =>
          files.link(from, to).pipe(
            Effect.tap(() =>
              Effect.sync(() => {
                if (to === `${repositoryRoot}/${landed}`)
                  stage = nodePath.posix.dirname(from);
              }),
            ),
          );

        const remove: FileSystem.FileSystem["remove"] = (path, options) =>
          path === stage
            ? Effect.fail(
                PlatformError.systemError({
                  _tag: "PermissionDenied",
                  module: "FileSystem",
                  method: "remove",
                  description: "injected staging cleanup failure",
                  pathOrDescriptor: path,
                }),
              )
            : files.remove(path, options);

        const result = yield* apply(planned).pipe(
          Effect.provide(
            Layer.fresh(Applier.layer).pipe(
              Layer.provide(
                Layer.succeed(
                  FileSystem.FileSystem,
                  FileSystem.FileSystem.of({ ...files, link, remove }),
                ),
              ),
            ),
          ),
        );

        assert(stage !== undefined);
        const residue = nodePath.posix.relative(repositoryRoot, stage);
        assert.deepStrictEqual(
          result.created,
          paths(landed, "packages/app/src/b.txt"),
        );
        assert.deepStrictEqual(
          result.failed.map(({ path }) => path),
          [residue],
        );
        assert.isTrue(
          result.failed[0]?.causes.some((cause) =>
            cause.includes("injected staging cleanup failure"),
          ),
        );
        assert.strictEqual(yield* readFile(landed), "A\n");
      }).pipe(Effect.provide(testPipeline)),
  );

  it.effect(
    "should continue publishing files after failing to publish a new owner manifest",
    () =>
      Effect.gen(function* () {
        yield* writeFiles({});
        const planned = yield* plan(app("manifest", "pair"));

        const fault = yield* withFault({
          method: "link",
          path: `${repositoryRoot}/${manifest}`,
        });

        const result = yield* fault.provide(apply(planned));

        assert.deepStrictEqual(
          result.failed.map(({ path }) => path),
          [manifest],
        );
        assert.deepStrictEqual(
          result.created,
          paths("packages/app/src/a.txt", "packages/app/src/b.txt"),
        );
        assert.isFalse(yield* exists(manifest));
        assert.strictEqual(yield* readFile("packages/app/src/a.txt"), "A\n");
        const files = yield* FileSystem.FileSystem;
        assert.sameMembers(
          yield* files.readDirectory(`${repositoryRoot}/packages/app`),
          ["src"],
        );
      }).pipe(Effect.provide(testPipeline)),
  );

  describe("when composing TypeScript", () => {
    it.effect(
      "should keep slot contributions in order and apply them once",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({
            [appFile]:
              "export const App = () => (\n  <main>\n    {/* @slot:components */}\n  </main>\n);\n",
          });
          yield* planAndApply("alpha-slot", "beta-slot");
          const once = yield* readFile(appFile);

          const repeated = yield* planAndApply("alpha-slot", "beta-slot");

          assert.isBelow(once.indexOf("<Alpha />"), once.indexOf("<Beta />"));
          assert.deepStrictEqual(repeated.skipped, paths(appFile));
          const twice = yield* readFile(appFile);
          assert.strictEqual(twice, once);
          assert.strictEqual(count(twice, /<Alpha \/>/g), 1);
          assert.strictEqual(count(twice, /<Beta \/>/g), 1);
          assert.strictEqual(count(twice, /from "\.\/cards"/g), 1);
        }).pipe(Effect.provide(testPipeline)),
    );

    it.effect(
      "should reuse an existing slot contribution when the catalog adds whitespace around it",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({
            [appFile]:
              'import { Alpha } from "./cards";\nexport const App = () => <main>{/* @slot:components */}<Alpha /></main>;\n',
          });
          yield* planAndApply("alpha-slot", "beta-slot");

          const written = yield* readFile(appFile);
          assert.strictEqual(count(written, /<Alpha \/>/g), 1);
          assert.match(written, /<Alpha \/>\s*<Beta \/>/);
        }).pipe(Effect.provide(testPipeline)),
    );

    it.effect(
      "should reuse padded JSX text before inserting the next contribution",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({
            [appFile]:
              "export const App = () => <main>{/* @slot:components */}  Slot label  </main>;\n",
          });
          yield* planAndApply("alpha-label-slot", "beta-slot");

          const written = yield* readFile(appFile);
          assert.strictEqual(count(written, /Slot label/g), 1);
          assert.match(written, /Slot label\s*<Beta \/>/);
        }).pipe(Effect.provide(testPipeline)),
    );

    it.effect("should apply slot content in a JSX fragment once", () =>
      Effect.gen(function* () {
        yield* writeFiles({
          [appFile]:
            "export const App = () => <>{/* @slot:components */}</>;\n",
        });
        yield* planAndApply("card-slot");
        const once = yield* readFile(appFile);

        yield* planAndApply("card-slot");

        assert.strictEqual(yield* readFile(appFile), once);
        assert.strictEqual(count(once, /<Card \/>/g), 1);
      }).pipe(Effect.provide(testPipeline)),
    );

    for (const { name, module, existing } of [
      {
        name: "outside the slot",
        module: "card-slot",
        existing:
          "export const App = () => (\n  <>\n    <main>\n      {/* @slot:components */}\n    </main>\n    <aside><Card /></aside>\n  </>\n);\n",
      },
      {
        name: "after the next sibling slot",
        module: "first-card-slot",
        existing:
          "export const App = () => (\n  <main>\n    {/* @slot:first */}\n    {/* @slot:second */}\n    <Card />\n  </main>\n);\n",
      },
    ]) {
      it.effect(
        `should insert slot content when matching content is ${name}`,
        () =>
          Effect.gen(function* () {
            yield* writeFiles({ [appFile]: existing });
            yield* planAndApply(module);

            const written = yield* readFile(appFile);
            assert.strictEqual(count(written, /<Card \/>/g), 2);

            if (module === "card-slot") {
              assert.match(
                written,
                /<main>[^]*@slot:components[^]*<Card \/>[^]*<\/main>/,
              );
              assert.match(written, /<aside>\s*<Card \/>\s*<\/aside>/);
            } else {
              assert.isBelow(
                written.indexOf("<Card />"),
                written.indexOf("{/* @slot:second */}"),
              );
            }
          }).pipe(Effect.provide(testPipeline)),
      );
    }

    it.effect(
      "should repeat a deeply nested object field and reject a change within it",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({
            [optionsFile]: "const Options = Schema.Struct({});\n",
          });
          yield* planAndApply("nested-string-field");
          const generated = yield* readFile(optionsFile);
          assert.include(generated, "Schema.String");
          const unchanged = yield* planAndApply("nested-string-field");
          assert.deepStrictEqual(unchanged.skipped, paths(optionsFile));
          assert.strictEqual(yield* readFile(optionsFile), generated);

          const value = nestedStruct("Schema.String").replaceAll(" })", ", })");
          const edited = `// Keep the local schema formatting.\nconst Options = Schema.Struct({ ...{ "input": ${value} }, ...{ other: Schema.String } });\n`;
          yield* writeFiles({ [optionsFile]: edited });
          const repeated = yield* planAndApply("nested-string-field");

          assert.deepStrictEqual(repeated.skipped, paths(optionsFile));
          assert.strictEqual(yield* readFile(optionsFile), edited);

          const changed = yield* Effect.flip(
            Effect.flatMap(plan(app("nested-number-field")), (planned) =>
              apply(planned),
            ),
          );

          assert.strictEqual(changed._tag, "ApplyError");
          assert.strictEqual(yield* readFile(optionsFile), edited);

          const computed =
            'const Options = Schema.Struct({ ["input"]: Schema.String });\n';

          yield* writeFiles({ [optionsFile]: computed });
          const computedPlan = yield* plan(app("options-field", "pair"));

          const computedFailure = yield* Effect.flip(
            apply(computedPlan, decideAll(computedPlan, "override")),
          );

          assert.strictEqual(computedFailure._tag, "ApplyError");
          assert.strictEqual(yield* readFile(optionsFile), computed);
          assert.isFalse(yield* exists("packages/app/src/a.txt"));
        }).pipe(Effect.provide(testPipeline)),
    );

    it.effect(
      "should keep the first layer when composition follows an array spread",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({
            [entryPoint]: [
              'import { Layer } from "effect";',
              "const optionalLayers: ReadonlyArray<Layer.Layer<never>> = [];",
              "const McpCapabilities = Layer.mergeAll(Layer.empty, ...optionalLayers);",
            ].join("\n"),
          });

          yield* planAndApply("datetime-toolkit");
          assert.match(
            yield* readFile(entryPoint),
            /Layer\.mergeAll\(\s*Layer\.empty,\s*\.\.\.optionalLayers,\s*McpServer\.toolkit\(DateTimeToolkit\)/,
          );
        }).pipe(Effect.provide(toolkitPipeline)),
    );

    it.effect(
      "should add named imports beside a namespace import of the same module",
      () =>
        Effect.gen(function* () {
          const namespaceImport =
            'import * as Toolkits from "@repo/ai/MathToolkit";';

          yield* writeFiles({
            [entryPoint]: [
              namespaceImport,
              'import { Layer } from "effect";',
              "",
              "const McpCapabilities = Layer.mergeAll(Layer.empty);",
              "",
            ].join("\n"),
          });

          yield* planAndApply("math-toolkit");
          const written = yield* readFile(entryPoint);
          const repeated = yield* planAndApply("math-toolkit");

          assert.include(written, namespaceImport);
          assert.include(
            written,
            'import { MathToolkit, MathToolkitHandlers } from "@repo/ai/MathToolkit";',
          );
          assert.match(written, /McpServer\.toolkit\(MathToolkit\)/);
          assert.deepStrictEqual(repeated.skipped, paths(entryPoint));
          assert.strictEqual(yield* readFile(entryPoint), written);
        }).pipe(Effect.provide(toolkitPipeline)),
    );

    it.effect(
      "should keep one binding per name when an older entry point imports it from another specifier",
      () =>
        Effect.gen(function* () {
          const legacyImport =
            'import { MathToolkit, MathToolkitHandlers, Prompts } from "@repo/ai";';

          yield* writeFiles({
            [entryPoint]: [
              legacyImport,
              'import { Layer } from "effect";',
              "",
              "const McpCapabilities = Layer.mergeAll(",
              "  Layer.empty,",
              "  McpServer.toolkit(MathToolkit).pipe(Layer.provide(MathToolkitHandlers)),",
              "  Prompts,",
              ");",
              "",
            ].join("\n"),
          });

          yield* planAndApply("math-toolkit", "datetime-toolkit");
          const written = yield* readFile(entryPoint);
          assert.include(written, legacyImport);
          assert.notInclude(written, "Layer.empty");
          assert.notInclude(written, '"@repo/ai/MathToolkit"');
          assert.deepStrictEqual(
            importedNames(written).toSorted(Order.String),
            [
              "DateTimeToolkit",
              "DateTimeToolkitHandlers",
              "Layer",
              "MathToolkit",
              "MathToolkitHandlers",
              "Prompts",
            ],
          );
          assert.strictEqual(
            count(written, /McpServer\.toolkit\(MathToolkit\)/g),
            1,
          );
          assert.strictEqual(
            count(written, /McpServer\.toolkit\(DateTimeToolkit\)/g),
            1,
          );
        }).pipe(Effect.provide(toolkitPipeline)),
    );
  });

  describe("repository state", () => {
    const officialLayer = pipelineLayer(OfficialCatalogLayer);

    const domain = selection(
      selected("package", "domain", "domain-api-contracts"),
    );

    const build = plan(domain);

    const packages = (...names: ReadonlyArray<string>) =>
      selection(...names.map((name) => selected("package", name)));

    const ownerManifest = (directory: string, name: string) =>
      writeFiles({ [`${directory}/package.json`]: JSON.stringify({ name }) });

    const decodeRecord = Schema.decodeUnknownEffect(
      Schema.fromJsonString(Schema.Record(Schema.String, Schema.Json)),
    );

    for (const runtime of [
      { _tag: "deno" },
      { _tag: "node", packageManager: "pnpm" },
    ] as const) {
      it.effect(
        `should preserve ${runtime._tag} workspace settings when nested packages are added incrementally`,
        () =>
          Effect.gen(function* () {
            yield* ownerManifest("packages/helper", "@repo/helper");
            yield* writeFiles({
              "packages/helper/templates/workspace/package.json": "{}",
              "package.json":
                '{"name":"project","workspaces":["apps/**","packages/**","tools/*"],"scripts":{"custom":"echo custom"}}',
              "deno.json":
                '{"workspace":["apps/**","packages/**"],"tasks":{"custom":"echo custom"}}',
              "pnpm-workspace.yaml":
                'packages:\n  - "apps/**"\n  - "packages/**"\n\nallowBuilds:\n  esbuild: true\n',
            });

            const configuration = new StackConfig({
              name: "project",
              runtime,
            });

            const planAt = (name: string) =>
              plan(
                selection(
                  selected("workspace", configuration.name),
                  selected("package", name),
                ),
                { config: configuration },
              );

            for (const name of ["sdk/client", "sdk/codecs"]) {
              const planned = yield* planAt(name);
              assert.deepStrictEqual(
                planned.conflicts.map((conflict) => conflict.path),
                name === "sdk/client" ? [] : ["README.md"],
              );
              const result = yield* apply(planned, decideAll(planned, "skip"));
              assert.deepStrictEqual(result.failed, []);
            }

            const members = [
              "packages/config-typescript",
              "packages/helper",
              "packages/sdk/client",
              "packages/sdk/codecs",
            ];

            const rootManifest = yield* decodeRecord(
              yield* readFile("package.json"),
            );

            assert.deepStrictEqual(rootManifest["workspaces"], [
              ...members,
              "tools/*",
            ]);
            assert.propertyVal(
              rootManifest["scripts"],
              "custom",
              "echo custom",
            );

            const denoManifest = yield* decodeRecord(
              yield* readFile("deno.json"),
            );

            assert.deepStrictEqual(denoManifest["workspace"], members);
            assert.deepStrictEqual(denoManifest["tasks"], {
              custom: "echo custom",
            });
            const pnpm = yield* readFile("pnpm-workspace.yaml");
            assert.strictEqual(
              pnpm,
              `packages:\n${members.map((member) => `  - ${member}\n`).join("")}\nallowBuilds:\n  esbuild: true\n`,
            );

            const withUserComment = pnpm.replace(
              "  - packages/helper\n",
              "  - packages/helper # maintained separately\n",
            );

            yield* writeFiles({ "pnpm-workspace.yaml": withUserComment });
            const repeated = yield* planAt("sdk/codecs");
            const result = yield* apply(repeated, decideAll(repeated, "skip"));

            assert.deepStrictEqual(result.failed, []);
            assert.strictEqual(
              yield* readFile("pnpm-workspace.yaml"),
              withUserComment,
            );
            assert.include(
              yield* readFile("deno.json"),
              '"custom": "echo custom"',
            );
            assert.deepStrictEqual(
              repeated.outcomes
                .filter(
                  ({ path, classification }) =>
                    (path === "package.json" || path === "deno.json") &&
                    classification !== "unchanged",
                )
                .map(({ path, classification }) => ({ path, classification })),
              [],
            );
            assert.strictEqual(
              repeated.outcomes.find(
                (outcome) => outcome.path === "pnpm-workspace.yaml",
              )?.classification,
              "unchanged",
            );
          }).pipe(Effect.provide(officialLayer)),
      );
    }

    const nestedManifest =
      '{"name":"@repo/sdk-client","scripts":{"type-check":"custom"}}';

    const planWithBomRootManifest = Effect.gen(function* () {
      yield* writeFiles({
        "package.json":
          '\uFEFF{"name":"project","workspaces":["apps/**","packages/**"]}',
        "packages/sdk/client/package.json": nestedManifest,
      });

      return selection(
        selected("workspace", "project"),
        selected("package", "sdk/client"),
      );
    });

    it.effect(
      "should apply a skipped package manifest beside a root manifest with a byte order mark",
      () =>
        Effect.gen(function* () {
          const planned = yield* plan(yield* planWithBomRootManifest);
          assert.include(
            planned.conflicts.map((conflict) => conflict.path),
            RepositoryPath.make("packages/sdk/client/package.json"),
          );

          const result = yield* apply(planned, decideAll(planned, "skip"));

          assert.deepStrictEqual(result.failed, []);
          assert.strictEqual(
            yield* readFile("packages/sdk/client/package.json"),
            nestedManifest,
          );
        }).pipe(Effect.provide(officialLayer)),
    );

    it.effect(
      "should resolve a captured Plan that skips a package manifest beside a root manifest with a byte order mark",
      () =>
        Effect.gen(function* () {
          const captured = yield* capture(yield* planWithBomRootManifest);

          const result = yield* captured.resolve(
            decideAll(captured.plan, "skip"),
          );

          assert.include(
            result.apply.skipped,
            RepositoryPath.make("packages/sdk/client/package.json"),
          );
          assert.deepStrictEqual(result.apply.failed, []);
        }).pipe(Effect.provide(officialLayer)),
    );

    for (const [label, path, contents] of [
      [
        "invalid YAML with a packages sequence",
        "pnpm-workspace.yaml",
        "packages: []\npackages: []\n",
      ],
      [
        "a non-sequence packages field",
        "pnpm-workspace.yaml",
        "packages: packages/*\n",
      ],
      ["invalid JSON", "package.json", '{"workspaces": [}'],
      [
        "a non-array workspace field",
        "deno.json",
        '{"workspace":"packages/*"}',
      ],
    ] as const) {
      it.effect(`should reject ${label} in ${path}`, () =>
        Effect.gen(function* () {
          yield* writeFiles({ [path]: contents });

          const failure = yield* Effect.flip(plan(app("pair")));

          assert.strictEqual(failure._tag, "PlanError");
          assert.isDefined(failure.cause);
          assert.strictEqual(yield* readFile(path), contents);
        }).pipe(Effect.provide(testPipeline)),
      );
    }

    for (const [directory, name] of [
      ["packages/domain", "@repo/other"],
      ["packages/domain/client", "@repo/client"],
      ["packages/Domain", "@repo/other"],
      ["packages", "@repo/sdk"],
    ] as const) {
      it.effect(
        `should reject placement without writes when ${directory} belongs to ${name}`,
        () =>
          Effect.gen(function* () {
            yield* ownerManifest(directory, name);

            const failure = yield* Effect.flip(build);

            assert.strictEqual(failure._tag, "PlanError");
            assert.include(failure.message, directory);
            assert.isFalse(yield* exists("packages/domain/src/Api.ts"));
          }).pipe(Effect.provide(officialLayer)),
      );
    }

    it.effect("should add to a package at its existing directory by name", () =>
      Effect.gen(function* () {
        yield* ownerManifest("packages/shared/domain", "@repo/domain");

        const planned = yield* build;
        const result = yield* apply(planned, decideAll(planned, "skip"));

        assert.deepStrictEqual(result.failed, []);
        assert.include(
          result.created,
          RepositoryPath.make("packages/shared/domain/src/Api.ts"),
        );
        assert.isFalse(yield* exists("packages/domain/package.json"));
      }).pipe(Effect.provide(officialLayer)),
    );

    it.effect("should report both directories when owners share a name", () =>
      Effect.gen(function* () {
        yield* ownerManifest("packages/first", "@repo/domain");
        yield* ownerManifest("packages/second", "@repo/domain");

        const failure = yield* Effect.flip(build);

        assert.strictEqual(failure._tag, "PlanError");
        assert.include(failure.message, "packages/first");
        assert.include(failure.message, "packages/second");
        assert.isFalse(yield* exists("packages/domain/package.json"));
      }).pipe(Effect.provide(officialLayer)),
    );

    for (const symbolic of [false, true]) {
      it.effect(
        `should reject discovery when a grouping directory has ${symbolic ? "a symbolic link" : "a malformed manifest"}`,
        () =>
          Effect.gen(function* () {
            const files = yield* FileSystem.FileSystem;

            if (symbolic) {
              yield* files.makeDirectory(`${repositoryRoot}/packages`, {
                recursive: true,
              });
              yield* files.symlink(
                "/missing-group",
                `${repositoryRoot}/packages/sdk`,
              );
            } else {
              yield* writeFiles({
                "packages/sdk/package.json": "invalid json",
              });
            }

            const failure = yield* Effect.flip(build);

            assert.strictEqual(failure._tag, "PlanError");
          }).pipe(Effect.provide(officialLayer)),
      );
    }

    it.effect(
      "should ignore owner manifests in hidden and dependency grouping directories",
      () =>
        Effect.gen(function* () {
          yield* ownerManifest("packages/.generated/domain", "@repo/domain");
          yield* ownerManifest("packages/Node_Modules/domain", "@repo/domain");

          const planned = yield* build;
          const result = yield* apply(planned);

          assert.deepStrictEqual(planned.baseline.packageOwners, []);
          assert.deepStrictEqual(result.failed, []);
          assert.include(
            result.created,
            RepositoryPath.make("packages/domain/package.json"),
          );
        }).pipe(Effect.provide(officialLayer)),
    );

    it.effect(
      "should reject an owner manifest with a case-mismatched filename",
      () =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const grouping = `${repositoryRoot}/packages/helper`;
          yield* ownerManifest("packages/helper", "@repo/helper");
          yield* build;
          yield* fs.rename(
            `${grouping}/package.json`,
            `${grouping}/Package.json`,
          );

          const failure = yield* Effect.flip(build);

          assert.strictEqual(failure._tag, "PlanError");
          assert.isFalse(yield* exists("packages/domain/package.json"));
        }).pipe(Effect.provide(officialLayer)),
    );

    it.effect(
      "should treat the workspace root name independently of an application owner name",
      () =>
        Effect.gen(function* () {
          const stackConfig = new StackConfig({
            name: "server-api",
            runtime: { _tag: "bun" },
          });

          yield* ownerManifest("apps/server-api", "server-api");

          const planned = yield* plan(
            selection(selected("workspace", stackConfig.name)),
            { config: stackConfig },
          );

          assert.deepStrictEqual(planned.baseline.packageOwners, [
            {
              path: RepositoryPath.make("apps/server-api"),
              name: "server-api",
            },
          ]);
        }).pipe(Effect.provide(officialLayer)),
    );

    it.effect(
      "should plan against the installed package when sdk/client aliases sdk-client",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({});
          yield* apply(yield* plan(packages("sdk-client")));
          const original = yield* readFile("packages/sdk-client/package.json");

          const planned = yield* plan(packages("sdk/client"));

          assert.include(
            planned.outcomes.map(({ path }) => path),
            RepositoryPath.make("packages/sdk-client/package.json"),
          );
          assert.notInclude(
            planned.outcomes.map(({ path }) => path),
            RepositoryPath.make("packages/sdk/client/package.json"),
          );
          assert.strictEqual(
            yield* readFile("packages/sdk-client/package.json"),
            original,
          );
          assert.isFalse(yield* exists("packages/sdk/client/src/index.ts"));
        }).pipe(Effect.provide(officialLayer)),
    );

    it.effect(
      "should complete later writes when a new owner contains an internal template manifest",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({});

          const result = yield* apply(
            yield* plan(app("manifest", "template-manifest", "pair")),
          );

          assert.deepStrictEqual(result.failed, []);
          assert.strictEqual(yield* readFile("packages/app/src/b.txt"), "B\n");
        }).pipe(Effect.provide(testPipeline)),
    );

    it.effect(
      "should ignore internal manifests and symlinks when adding beside an existing owner",
      () =>
        Effect.gen(function* () {
          const files = yield* FileSystem.FileSystem;
          yield* ownerManifest("packages/helper", "@repo/helper");
          yield* ownerManifest("packages/helper/dist", "@repo/helper");
          yield* writeFiles({
            "packages/helper/tests/fixtures/package.json": "{}",
          });
          yield* files.symlink(
            "/missing-source",
            `${repositoryRoot}/packages/helper/source-link`,
          );

          const planned = yield* build;
          const result = yield* apply(planned);

          assert.deepStrictEqual(planned.baseline.packageOwners, [
            {
              path: RepositoryPath.make("packages/helper"),
              name: "@repo/helper",
            },
          ]);
          assert.deepStrictEqual(result.failed, []);
          assert.include(
            result.created,
            RepositoryPath.make("packages/domain/package.json"),
          );
        }).pipe(Effect.provide(officialLayer)),
    );

    for (const change of ["removed", "renamed", "discovered"] as const) {
      it.effect(
        `should reject Apply when a helper owner is ${change} after planning`,
        () =>
          Effect.gen(function* () {
            const files = yield* FileSystem.FileSystem;
            const discovered = change === "discovered";
            yield* ownerManifest(
              discovered ? "packages/unrelated" : "packages/helper",
              discovered ? "@repo/unrelated" : "@repo/helper",
            );
            const planned = yield* build;
            yield* change === "removed"
              ? files.remove(`${repositoryRoot}/packages/helper/package.json`)
              : ownerManifest(
                  "packages/helper",
                  discovered ? "@repo/helper" : "@repo/changed",
                );

            const failure = yield* Effect.flip(apply(planned));

            assert(Predicate.isTagged(failure, "StalePlan"));
            assert.deepStrictEqual(failure.partialResult.created, []);
          }).pipe(Effect.provide(officialLayer)),
      );
    }

    it.effect("should plan and apply beneath a missing repository root", () =>
      Effect.gen(function* () {
        const root = "/future/repo";
        const planned = yield* plan(app("pair"), { repositoryRoot: root });
        assert.strictEqual(planned.baseline.root, root);

        const captured = yield* capture(app("pair"), { repositoryRoot: root });
        const previewed = yield* captured.resolve([]);
        assert.include(
          previewed.apply.created,
          RepositoryPath.make("packages/app/src/a.txt"),
        );
        assert.isFalse(yield* exists(".", root));

        const result = yield* apply(planned, [], root);
        assert.include(
          result.created,
          RepositoryPath.make("packages/app/src/a.txt"),
        );
        assert.strictEqual(
          yield* readFile("packages/app/src/a.txt", root),
          "A\n",
        );
      }).pipe(Effect.provide(testPipeline)),
    );

    it.effect("should accept an alias that resolves to the planned root", () =>
      Effect.gen(function* () {
        const files = yield* FileSystem.FileSystem;
        yield* writeFiles({});
        yield* files.symlink(repositoryRoot, "/alias");
        const planned = yield* plan(app("pair"));

        const result = yield* apply(planned, [], "/alias");

        assert.deepStrictEqual(result.failed, []);
        assert.strictEqual(yield* readFile("packages/app/src/a.txt"), "A\n");
      }).pipe(Effect.provide(testPipeline)),
    );

    for (const [label, bytes] of [
      ["a NUL in otherwise valid UTF-8", Uint8Array.of(0x41, 0x00)],
      ["invalid UTF-8 without NUL", Uint8Array.of(0xff)],
    ] as const) {
      it.effect(`should reject a planned text file containing ${label}`, () =>
        Effect.gen(function* () {
          const files = yield* FileSystem.FileSystem;
          yield* writeFiles({ "packages/app/src/.keep": "" });
          yield* files.writeFile(
            `${repositoryRoot}/packages/app/src/a.txt`,
            bytes,
          );

          const failure = yield* Effect.flip(plan(app("pair")));

          assert.strictEqual(failure._tag, "PlanError");
        }).pipe(Effect.provide(testPipeline)),
      );
    }

    it.effect("should reject a symbolic link at a planned path", () =>
      Effect.gen(function* () {
        const files = yield* FileSystem.FileSystem;
        yield* writeFiles({ "packages/app/src/.keep": "" });
        yield* files.writeFileString("/external.txt", "external");
        yield* files.symlink(
          "/external.txt",
          `${repositoryRoot}/packages/app/src/a.txt`,
        );

        const failure = yield* Effect.flip(plan(app("pair")));

        assert.strictEqual(failure._tag, "PlanError");
        assert.include(failure.message, "packages/app/src/a.txt");
      }).pipe(Effect.provide(testPipeline)),
    );

    it.effect("should reject a newly created planned path before Apply", () =>
      Effect.gen(function* () {
        yield* writeFiles({});
        const planned = yield* plan(app("pair"));
        yield* writeFiles({
          "packages/app/src/a.txt": "private new content",
        });

        const applyFailure = yield* Effect.flip(apply(planned));

        assert(Predicate.isTagged(applyFailure, "StalePlan"));
        assert.deepInclude(applyFailure.changes, {
          path: "packages/app/src/a.txt",
          kind: "created",
        });
        assert.notInclude(applyFailure.message, "private new content");
        assert.deepStrictEqual(applyFailure.partialResult.created, []);
        assert.strictEqual(
          yield* readFile("packages/app/src/a.txt"),
          "private new content",
        );
      }).pipe(Effect.provide(testPipeline)),
    );

    it.effect(
      "should reject a different repository even when planned paths match",
      () =>
        Effect.gen(function* () {
          yield* writeFiles({});
          yield* writeFiles({}, "/other");
          const planned = yield* plan(app("pair"));

          const failure = yield* Effect.flip(apply(planned, [], "/other"));

          assert(Predicate.isTagged(failure, "StalePlan"));
          assert.deepInclude(failure.changes, {
            path: ".",
            kind: "rootChanged",
          });
        }).pipe(Effect.provide(testPipeline)),
    );

    it.effect("should make a Plan stale after its first successful Apply", () =>
      Effect.gen(function* () {
        yield* writeFiles({});
        const planned = yield* plan(app("pair"));
        const first = yield* apply(planned);
        assert.isAbove(first.created.length, 0);

        const second = yield* Effect.flip(apply(planned));

        assert(Predicate.isTagged(second, "StalePlan"));
        assert.deepStrictEqual(second.partialResult.created, []);
      }).pipe(Effect.provide(testPipeline)),
    );

    for (const { name, change, kind } of [
      {
        name: "changed contents",
        change: (original: string) => `private changed ${original}`,
        kind: "modified",
      },
      {
        name: "an added byte order mark",
        change: (original: string) => `﻿${original}`,
        kind: "modified",
      },
    ] as const) {
      it.effect(
        `should detect ${name} in an unchanged file and accept it once restored`,
        () =>
          Effect.gen(function* () {
            yield* writeFiles({});
            yield* apply(yield* plan(app("pair")));
            const planned = yield* plan(app("pair"));
            const path = "packages/app/src/a.txt";
            const original = yield* readFile(path);
            yield* writeFiles({ [path]: change(original) });

            const failure = yield* Effect.flip(apply(planned));
            yield* writeFiles({ [path]: original });
            const restored = yield* apply(planned);

            assert(Predicate.isTagged(failure, "StalePlan"));
            assert.deepInclude(failure.changes, {
              path: RepositoryPath.make(path),
              kind,
            });
            assert.notInclude(failure.message, "private changed");
            assert.deepStrictEqual(restored.failed, []);
          }).pipe(Effect.provide(testPipeline)),
      );
    }

    it.effect("should reject deletion of an existing planned file", () =>
      Effect.gen(function* () {
        const files = yield* FileSystem.FileSystem;
        yield* writeFiles({});
        yield* apply(yield* plan(app("pair")));
        const planned = yield* plan(app("pair"));
        yield* files.remove(`${repositoryRoot}/packages/app/src/a.txt`);

        const failure = yield* Effect.flip(apply(planned));

        assert(Predicate.isTagged(failure, "StalePlan"));
        assert.deepInclude(failure.changes, {
          path: "packages/app/src/a.txt",
          kind: "deleted",
        });
      }).pipe(Effect.provide(testPipeline)),
    );

    it.effect(
      "should report an unreadable planned file as a stale type change",
      () =>
        Effect.gen(function* () {
          const path = RepositoryPath.make("packages/app/src/a.txt");
          yield* writeFiles({ [path]: "A\n" });
          const planned = yield* plan(app("pair"));

          const fault = yield* withFault({
            method: "readFile",
            path: `${repositoryRoot}/${path}`,
          });

          const failure = yield* Effect.flip(fault.provide(apply(planned)));

          assert(Predicate.isTagged(failure, "StalePlan"));
          assert.deepStrictEqual(failure.changes, [
            { path, kind: "typeChanged" },
          ]);
          assert.deepStrictEqual(failure.partialResult.created, []);
          assert.isFalse(yield* exists("packages/app/src/b.txt"));
          assert.strictEqual(yield* readFile(path), "A\n");
        }).pipe(Effect.provide(testPipeline)),
    );

    it.effect(
      "should report a directory replacing a planned file as a stale type change",
      () =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = RepositoryPath.make("packages/app/src/a.txt");
          const absolutePath = `${repositoryRoot}/${path}`;
          yield* writeFiles({ [path]: "A\n" });
          const planned = yield* plan(app("pair"));
          yield* fs.remove(absolutePath);
          yield* fs.makeDirectory(absolutePath);

          const failure = yield* Effect.flip(apply(planned));

          assert(Predicate.isTagged(failure, "StalePlan"));
          assert.deepStrictEqual(failure.changes, [
            { path, kind: "typeChanged" },
          ]);
          assert.deepStrictEqual(failure.partialResult.created, []);
          assert.isFalse(yield* exists("packages/app/src/b.txt"));
        }).pipe(Effect.provide(testPipeline)),
    );

    it.effect(
      "should report preflight path changes and an unreadable owner before writing",
      () =>
        Effect.gen(function* () {
          const owner = "packages/existing/package.json";
          const manifestContents = '{"name":"@repo/existing"}';
          yield* writeFiles({ [owner]: manifestContents });
          const planned = yield* plan(app("pair"));
          yield* writeFiles({ "packages/app/src/a.txt": "external content" });

          const fault = yield* withFault({
            method: "readFile",
            path: `${repositoryRoot}/${owner}`,
          });

          const failure = yield* Effect.flip(fault.provide(apply(planned)));

          assert.isTrue(yield* fault.fired);

          assert(Predicate.isTagged(failure, "StalePlan"));

          for (const path of [
            "packages/app",
            "packages/app/src",
            "packages/app/src/a.txt",
          ]) {
            assert.deepInclude(failure.changes, { path, kind: "created" });
          }

          assert.deepInclude(failure.changes, { path: ".", kind: "modified" });
          assert.strictEqual(yield* readFile(owner), manifestContents);
          assert.deepStrictEqual(failure.partialResult.created, []);
          assert.deepStrictEqual(failure.partialResult.modified, []);
          assert.strictEqual(
            yield* readFile("packages/app/src/a.txt"),
            "external content",
          );
          assert.isFalse(yield* exists("packages/app/src/b.txt"));
        }).pipe(Effect.provide(testPipeline)),
    );

    it.effect("should treat a changed skipped conflict as a stale Plan", () =>
      Effect.gen(function* () {
        const tsconfig = "packages/app/tsconfig.json";
        yield* writeFiles({ [tsconfig]: "{}\n" });
        const planned = yield* plan(app("tsconfig", "pair"));
        yield* writeFiles({ [tsconfig]: '{"changed":true}\n' });

        const failure = yield* Effect.flip(
          apply(planned, decideAll(planned, "skip")),
        );

        assert(Predicate.isTagged(failure, "StalePlan"));
        assert.deepInclude(failure.changes, {
          path: tsconfig,
          kind: "modified",
        });
        assert.deepStrictEqual(failure.partialResult.created, []);
        assert.strictEqual(yield* readFile(tsconfig), '{"changed":true}\n');
      }).pipe(Effect.provide(testPipeline)),
    );

    for (const scenario of [
      "a foreign owner appears",
      "an owner manifest becomes unreadable",
    ]) {
      it.effect(`should stop when ${scenario} during Apply`, () =>
        Effect.gen(function* () {
          const files = yield* FileSystem.FileSystem;
          const owner = "packages/foreign/package.json";
          const pending = "packages/app/src/a.txt";
          const original = "local content\n";
          const writeOwner = ownerManifest("packages/foreign", "@repo/foreign");

          const unreadable =
            scenario === "an owner manifest becomes unreadable";

          yield* writeFiles({ [pending]: original });

          if (unreadable) yield* writeOwner;
          const planned = yield* plan(app("manifest", "pair"));

          const fault = yield* withFault(
            unreadable
              ? {
                  method: "readFile",
                  path: `${repositoryRoot}/${owner}`,
                  when: files.exists(`${repositoryRoot}/${manifest}`),
                }
              : {
                  method: "link",
                  path: `${repositoryRoot}/${manifest}`,
                  before: writeOwner.pipe(
                    Effect.provideService(FileSystem.FileSystem, files),
                  ),
                },
          );

          const failure = yield* Effect.flip(
            fault.provide(apply(planned, decideAll(planned, "override"))),
          );

          assert.isTrue(yield* fault.fired);
          assert(Predicate.isTagged(failure, "StalePlan"));
          assert.deepInclude(failure.changes, { path: ".", kind: "modified" });
          assert.deepStrictEqual(
            failure.partialResult,
            new ApplyResult({
              created: paths(manifest),
              modified: [],
              skipped: [],
              failed: [],
            }),
          );
          assert.isTrue(yield* exists(manifest));
          assert.strictEqual(yield* readFile(pending), original);
          assert.isFalse(yield* exists("packages/app/src/b.txt"));
          assert.strictEqual(
            yield* readFile(owner),
            '{"name":"@repo/foreign"}',
          );
        }).pipe(Effect.provide(testPipeline)),
      );
    }

    it.effect(
      "should stop with a partial result when a later path changes during Apply",
      () =>
        Effect.gen(function* () {
          const files = yield* FileSystem.FileSystem;
          yield* writeFiles({});
          const planned = yield* plan(app("manifest", "pair"));

          const fault = yield* withFault({
            method: "link",
            path: `${repositoryRoot}/packages/app/package.json`,
            before: writeFiles({
              "packages/app/src/a.txt": "external late drift",
            }).pipe(Effect.provideService(FileSystem.FileSystem, files)),
          });

          const failure = yield* Effect.flip(fault.provide(apply(planned)));

          assert.isTrue(yield* fault.fired);
          assert(Predicate.isTagged(failure, "StalePlan"));
          assert.deepInclude(failure.changes, {
            path: "packages/app/src/a.txt",
            kind: "created",
          });
          assert.deepStrictEqual(
            failure.partialResult.created,
            paths("packages/app/package.json"),
          );
          assert.deepStrictEqual(failure.partialResult.modified, []);
          assert.isFalse(yield* exists("packages/app/src/b.txt"));
          assert.strictEqual(
            yield* readFile("packages/app/src/a.txt"),
            "external late drift",
          );
        }).pipe(Effect.provide(testPipeline)),
    );
  });
});

describe("Guarded checkout publication", () => {
  const first = "packages/app/src/a.txt";
  const second = "packages/app/src/b.txt";
  const manifest = "packages/app/package.json";

  const resolve = Effect.fnUntraced(function* (
    modules: ReadonlyArray<string>,
    decision: "skip" | "override" = "skip",
  ) {
    const blueprints = yield* BlueprintResolver;
    const planner = yield* Planner;
    const blueprint = yield* blueprints.resolve(app(...modules), config);

    const captured = yield* planner.capturePublication({
      blueprint,
      config,
      repositoryRoot,
    });

    return yield* captured.resolve(decideAll(captured.plan, decision));
  });

  const publish = Effect.fnUntraced(function* (
    resolved: Effect.Success<ReturnType<typeof resolve>>,
  ) {
    const applier = yield* Applier;

    return yield* applier.publish({
      candidate: resolved.candidate,
      repositoryRoot,
    });
  });

  const withPublicationFault = (
    base: FileSystem.FileSystem,
    overrides: Partial<
      Pick<
        FileSystem.FileSystem,
        "link" | "remove" | "readDirectory" | "writeFileString"
      >
    >,
  ) =>
    Layer.fresh(Applier.layer).pipe(
      Layer.provide(
        Layer.succeed(
          FileSystem.FileSystem,
          FileSystem.FileSystem.of({ ...base, ...overrides }),
        ),
      ),
    );

  it.effect(
    "reports owned staging residue separately from the landed write",
    () =>
      Effect.gen(function* () {
        yield* writeFiles({});
        const resolved = yield* resolve(["pair"]);
        const files = yield* FileSystem.FileSystem;
        let stage: string | undefined;

        const link: FileSystem.FileSystem["link"] = (from, to) =>
          files.link(from, to).pipe(
            Effect.tap(() =>
              Effect.sync(() => {
                if (to === `${repositoryRoot}/${first}`)
                  stage = nodePath.posix.dirname(from);
              }),
            ),
          );

        const remove: FileSystem.FileSystem["remove"] = (path, options) =>
          path === stage
            ? Effect.fail(
                PlatformError.systemError({
                  _tag: "PermissionDenied",
                  module: "FileSystem",
                  method: "remove",
                  description: "injected staging cleanup failure",
                  pathOrDescriptor: path,
                }),
              )
            : files.remove(path, options);

        const failure = yield* publish(resolved).pipe(
          Effect.provide(withPublicationFault(files, { link, remove })),
          Effect.flip,
        );

        assert(Predicate.isTagged(failure, "PublicationError"));
        assert(stage !== undefined);
        assert(failure.cleanup !== undefined);
        assert.equal(
          failure.cleanup.path,
          nodePath.posix.relative(repositoryRoot, stage),
        );
        assert(failure.cleanup.cause instanceof Error);
        assert.include(
          failure.cleanup.cause.message,
          "injected staging cleanup failure",
        );
        assert.include(
          failure.directories,
          RepositoryPath.make(nodePath.posix.relative(repositoryRoot, stage)),
        );
        assert.deepStrictEqual(failure.partialResult.created, paths(first));
        assert.deepStrictEqual(failure.partialResult.failed, []);
        assert.deepStrictEqual(failure.unattempted, paths(second));
        assert.strictEqual((yield* files.stat(stage)).type, "Directory");
        assert.strictEqual(yield* readFile(first), "A\n");
        assert.isFalse(yield* exists(second));
      }).pipe(Effect.provide(testPipeline)),
  );

  it.effect("preserves a competing create at the publication boundary", () =>
    Effect.gen(function* () {
      yield* writeFiles({});
      const resolved = yield* resolve(["pair"]);
      const files = yield* FileSystem.FileSystem;
      const destination = `${repositoryRoot}/${first}`;

      const link: FileSystem.FileSystem["link"] = (from, to) => {
        const compete =
          to === destination
            ? files.writeFileString(destination, "competing content")
            : Effect.void;

        return compete.pipe(Effect.andThen(files.link(from, to)));
      };

      const failure = yield* publish(resolved).pipe(
        Effect.provide(withPublicationFault(files, { link })),
        Effect.flip,
      );

      assert(Predicate.isTagged(failure, "PublicationError"));
      assert.deepStrictEqual(failure.partialResult.created, []);
      assert.isEmpty(failure.partialResult.failed);
      assert.deepInclude(failure.changes, { path: first, kind: "created" });
      assert.deepStrictEqual(failure.unattempted, paths(second));
      assert.strictEqual(yield* readFile(first), "competing content");
      assert.isFalse(yield* exists(second));
      assert.deepStrictEqual(
        yield* files.readDirectory(`${repositoryRoot}/packages/app/src`),
        ["a.txt"],
      );
    }).pipe(Effect.provide(testPipeline)),
  );

  it.effect(
    "rejects drift on a skipped conflict before publishing anything",
    () =>
      Effect.gen(function* () {
        const skipped = "packages/app/tsconfig.json";
        yield* writeFiles({ [skipped]: "{}\n" });
        const resolved = yield* resolve(["tsconfig", "pair"]);
        assert.include(
          resolved.preview.apply.skipped,
          RepositoryPath.make(skipped),
        );
        yield* writeFiles({ [skipped]: '{ "edited": true }\n' });

        const failure = yield* Effect.flip(publish(resolved));

        assert(Predicate.isTagged(failure, "PublicationError"));
        assert.deepInclude(failure.changes, {
          path: skipped,
          kind: "modified",
        });
        assert.deepStrictEqual(failure.unattempted, paths(first, second));
        assert.deepStrictEqual(failure.partialResult.created, []);
        assert.isFalse(yield* exists(first));
      }).pipe(Effect.provide(testPipeline)),
  );

  it.effect("rejects a replacement checkout with identical contents", () =>
    Effect.gen(function* () {
      yield* writeFiles({ [first]: "A\n" });
      const resolved = yield* resolve(["pair"]);
      const files = yield* FileSystem.FileSystem;
      yield* files.rename(repositoryRoot, `${repositoryRoot}-original`);
      yield* writeFiles({ [first]: "A\n" });

      const failure = yield* Effect.flip(publish(resolved));

      assert(Predicate.isTagged(failure, "PublicationError"));
      assert.deepInclude(failure.changes, { path: ".", kind: "rootChanged" });
      assert.deepStrictEqual(failure.partialResult.created, []);
      assert.deepStrictEqual(failure.unattempted, paths(second));
      assert.strictEqual(yield* readFile(first), "A\n");
      assert.isFalse(yield* exists(second));
    }).pipe(Effect.provide(testPipeline)),
  );

  it.effect(
    "stops after the first write failure and reports the remaining writes",
    () =>
      Effect.gen(function* () {
        yield* writeFiles({});
        const resolved = yield* resolve(["manifest", "pair"]);
        const files = yield* FileSystem.FileSystem;

        const link: FileSystem.FileSystem["link"] = (from, to) =>
          to === `${repositoryRoot}/${first}`
            ? Effect.fail(
                PlatformError.systemError({
                  _tag: "PermissionDenied",
                  module: "FileSystem",
                  method: "link",
                  description: "injected publication failure",
                  pathOrDescriptor: to,
                }),
              )
            : files.link(from, to);

        const failure = yield* publish(resolved).pipe(
          Effect.provide(withPublicationFault(files, { link })),
          Effect.flip,
        );

        assert(Predicate.isTagged(failure, "PublicationError"));
        assert.deepStrictEqual(failure.partialResult.created, paths(manifest));
        assert.deepStrictEqual(
          failure.partialResult.failed.map(({ path }) => path),
          paths(first),
        );
        assert.include(failure.partialResult.failed[0]?.reason ?? "", first);
        assert.deepStrictEqual(failure.unattempted, paths(second));
        assert.sameMembers(
          [...failure.directories],
          paths("packages", "packages/app", "packages/app/src"),
        );
        assert.isTrue(yield* exists(manifest));
        assert.isFalse(yield* exists(first));
        assert.isFalse(yield* exists(second));
        assert.deepStrictEqual(
          yield* files.readDirectory(`${repositoryRoot}/packages/app/src`),
          [],
        );
      }).pipe(Effect.provide(testPipeline)),
  );

  it.effect("reports the next destination as unattempted when it drifts", () =>
    Effect.gen(function* () {
      yield* writeFiles({});
      const resolved = yield* resolve(["manifest", "pair"]);
      const files = yield* FileSystem.FileSystem;

      const link: FileSystem.FileSystem["link"] = (from, to) => {
        const commit = files.link(from, to);

        if (to !== `${repositoryRoot}/${manifest}`) return commit;

        return commit.pipe(
          Effect.andThen(
            writeFiles({ [first]: "external edit" }).pipe(
              Effect.provideService(FileSystem.FileSystem, files),
            ),
          ),
        );
      };

      const failure = yield* publish(resolved).pipe(
        Effect.provide(withPublicationFault(files, { link })),
        Effect.flip,
      );

      assert(Predicate.isTagged(failure, "PublicationError"));
      assert.deepStrictEqual(failure.partialResult.created, paths(manifest));
      assert.deepStrictEqual(failure.partialResult.failed, []);
      assert.deepInclude(failure.changes, { path: first, kind: "created" });
      assert.deepStrictEqual(failure.unattempted, paths(first, second));
      assert.isTrue(yield* exists(manifest));
      assert.strictEqual(yield* readFile(first), "external edit");
      assert.isFalse(yield* exists(second));
    }).pipe(Effect.provide(testPipeline)),
  );

  it.effect(
    "preserves a late replacement edit and reports only pending paths",
    () =>
      Effect.gen(function* () {
        yield* writeFiles({ [first]: "local content\n" });
        const resolved = yield* resolve(["manifest", "pair"], "override");
        const files = yield* FileSystem.FileSystem;
        const destination = `${repositoryRoot}/${first}`;
        let staged = false;

        const writeFileString: FileSystem.FileSystem["writeFileString"] = (
          path,
          value,
          options,
        ) =>
          files.writeFileString(path, value, options).pipe(
            Effect.tap(() =>
              Effect.sync(() => {
                if (value === "A\n") staged = true;
              }),
            ),
          );

        const readDirectory: FileSystem.FileSystem["readDirectory"] =
          Effect.fnUntraced(function* (path, options) {
            if (staged && path === `${repositoryRoot}/packages`) {
              staged = false;
              yield* files.writeFileString(destination, "concurrent edit");
            }

            return yield* files.readDirectory(path, options);
          });

        const failure = yield* publish(resolved).pipe(
          Effect.provide(
            withPublicationFault(files, { writeFileString, readDirectory }),
          ),
          Effect.flip,
        );

        assert(Predicate.isTagged(failure, "PublicationError"));
        assert.deepStrictEqual(failure.partialResult.created, paths(manifest));
        assert.isEmpty(failure.partialResult.failed);
        assert.deepInclude(failure.changes, { path: first, kind: "modified" });
        assert.deepStrictEqual(failure.unattempted, paths(first, second));
        assert.strictEqual(yield* readFile(first), "concurrent edit");
        assert.isFalse(yield* exists(second));
      }).pipe(Effect.provide(testPipeline)),
  );

  it.effect("preserves the current file permissions during replacement", () =>
    Effect.gen(function* () {
      yield* writeFiles({ [first]: "local content\n" });
      const resolved = yield* resolve(["pair"], "override");
      const files = yield* FileSystem.FileSystem;
      const destination = `${repositoryRoot}/${first}`;
      yield* files.chmod(destination, 0o751);

      const result = yield* publish(resolved);

      assert.deepStrictEqual(result.modified, paths(first));
      assert.strictEqual(yield* readFile(first), "A\n");
      assert.strictEqual((yield* files.stat(destination)).mode & 0o777, 0o751);
    }).pipe(Effect.provide(testPipeline)),
  );
});

describe("Captured Plan", () => {
  const decodeJson = Schema.decodeUnknownSync(
    Schema.fromJsonString(Schema.Json),
  );

  const manifest = "packages/app/package.json";

  // Writes a manifest whose name differs from the target's package name, so only Apply sees the owner collision.
  const foreignNamePipeline = pipelineLayer(
    CatalogReader.fromFragments([
      {
        targets: [target("package")],
        modules: [
          module("helper-manifest", "package", {
            contributions: [
              {
                _tag: "file",
                path: "{{stack:targetPath}}/package.json",
                contents: '{ "name": "@repo/helper" }\n',
              },
            ],
          }),
        ],
      },
    ]),
  );

  const tsconfig = "packages/app/tsconfig.json";

  it.effect(
    "should preview an incremental Apply without touching the host repository",
    () =>
      Effect.gen(function* () {
        const original = '{"name":"@repo/app","private":true}';
        yield* writeFiles({
          [manifest]: original,
          [tsconfig]: "{}\n",
        });
        const captured = yield* capture(app("scripts", "tsconfig", "pair"));
        const planned = captured.plan;
        const edited = '{"name":"@repo/app","private":false}';
        yield* writeFiles({ [manifest]: edited });

        const result = yield* captured.resolve(decideAll(planned, "skip"));

        assert.deepStrictEqual(
          result.apply.created,
          paths("packages/app/src/a.txt", "packages/app/src/b.txt"),
        );
        assert.deepStrictEqual(result.apply.modified, paths(manifest));
        assert.deepStrictEqual(result.apply.skipped, paths(tsconfig));
        assert.deepStrictEqual(result.apply.failed, []);
        assert.deepStrictEqual(
          decodeJson(
            result.files.find(({ path }) => path === manifest)?.contents,
          ),
          {
            name: "@repo/app",
            private: true,
            scripts: { dev: "vite" },
          },
        );
        assert.strictEqual(yield* readFile(manifest), edited);
        assert.strictEqual(yield* readFile(tsconfig), "{}\n");
        assert.isFalse(yield* exists("packages/app/src"));
      }).pipe(Effect.provide(testPipeline)),
  );

  it.effect(
    "should reject an owner collision outside the Plan baseline like host Apply",
    () =>
      Effect.gen(function* () {
        yield* writeFiles({
          "packages/helper/package.json": '{"name":"@repo/helper"}',
        });
        const captured = yield* capture(app("helper-manifest"));
        const planned = captured.plan;

        const previewed = yield* Effect.flip(captured.resolve([]));
        const applied = yield* Effect.flip(apply(planned));

        assert.strictEqual(previewed._tag, "ApplyError");
        assert.strictEqual(applied._tag, "ApplyError");
        assert(previewed.cause instanceof Error);
        assert.include(previewed.cause.message, "@repo/helper");
        assert.include(applied.message, "@repo/helper");
        assert.isFalse(yield* exists(manifest));
      }).pipe(Effect.provide(foreignNamePipeline)),
  );

  it.effect(
    "should preserve an established owner when a manifest override would rename it",
    () =>
      Effect.gen(function* () {
        const original = '{"name":"@repo/app"}';
        yield* writeFiles({ [manifest]: original });
        const captured = yield* capture(app("helper-manifest"));
        const planned = captured.plan;
        const decisions = decideAll(planned, "override");

        const previewed = yield* Effect.flip(captured.resolve(decisions));
        const applied = yield* Effect.flip(apply(planned, decisions));

        assert.strictEqual(previewed._tag, "ApplyError");
        assert.strictEqual(applied._tag, "ApplyError");
        assert.strictEqual(yield* readFile(manifest), original);
      }).pipe(Effect.provide(foreignNamePipeline)),
  );

  it.effect("ignores an unused workspace manifest directory after a skip", () =>
    Effect.gen(function* () {
      yield* writeFiles({ [manifest]: '{"name":"@repo/app"}' });
      const files = yield* FileSystem.FileSystem;
      yield* files.makeDirectory(`${repositoryRoot}/deno.json`);
      const captured = yield* capture(app("helper-manifest", "pair"));
      const decisions = decideAll(captured.plan, "skip");
      assert.deepStrictEqual(
        decisions.map(({ path }) => path),
        paths(manifest),
      );

      const preview = yield* captured.resolve(decisions);
      assert.deepInclude(preview.files, {
        path: "packages/app/a.txt",
        status: "created",
        contents: "A",
      });
      assert.include(preview.apply.skipped, RepositoryPath.make(manifest));
    }).pipe(
      Effect.provide(
        pipelineLayer(
          CatalogReader.fromFragments([
            {
              targets: [target("package")],
              modules: [
                module("pair", "package", {
                  contributions: [
                    {
                      _tag: "file",
                      path: "{{stack:targetPath}}/a.txt",
                      contents: "A",
                    },
                  ],
                }),
                module("helper-manifest", "package", {
                  contributions: [
                    {
                      _tag: "file",
                      path: "{{stack:targetPath}}/package.json",
                      contents: '{"name":"@repo/helper"}',
                      conflictOnModify: true,
                    },
                  ],
                }),
              ],
            },
          ]),
        ),
      ),
    ),
  );

  it.effect("rejects a linked config when the catalog plans to write it", () =>
    Effect.gen(function* () {
      yield* writeFiles({ "settings.json": "{}" });
      const files = yield* FileSystem.FileSystem;
      yield* files.symlink(
        "settings.json",
        `${repositoryRoot}/stack.effect.json`,
      );

      const failure = yield* Effect.flip(
        capture(selection(selected("workspace", "project"))),
      );

      assert.include(
        failure.message,
        "Symbolic link in repository path stack.effect.json",
      );
      assert.strictEqual(yield* readFile("settings.json"), "{}");
    }).pipe(
      Effect.provide(
        pipelineLayer(
          CatalogReader.fromFragments([
            {
              targets: [
                target("workspace", {
                  contributions: [
                    { _tag: "file", path: "stack.effect.json", contents: "{}" },
                  ],
                }),
              ],
              modules: [],
            },
          ]),
        ),
      ),
    ),
  );

  it.effect("should use POSIX paths when the host uses Windows", () =>
    Effect.gen(function* () {
      const hostFileSystem = yield* MemoryFileSystem.make.pipe(
        Effect.provide(BrowserCrypto.layer),
      );

      const posixPath = yield* Path.Path.pipe(Effect.provide(Path.layer));

      const windowsPath = Path.Path.of({
        ...posixPath,
        sep: "\\",
        basename: nodePath.win32.basename,
        dirname: nodePath.win32.dirname,
        extname: nodePath.win32.extname,
        format: nodePath.win32.format,
        isAbsolute: nodePath.win32.isAbsolute,
        join: nodePath.win32.join,
        normalize: nodePath.win32.normalize,
        parse: nodePath.win32.parse,
        relative: nodePath.win32.relative,
        resolve: nodePath.win32.resolve,
        toNamespacedPath: nodePath.win32.toNamespacedPath,
      });

      const hostLayer = Layer.mergeAll(
        Layer.succeed(FileSystem.FileSystem, hostFileSystem),
        Layer.succeed(Path.Path, windowsPath),
        BrowserCrypto.layer,
        TestCatalogLayer,
      );

      const windowsRoot = "C:\\repo";
      // Root files only: the memory host cannot create Windows directories.
      const original = '{"name":"windows-app"}';
      const hostManifest = nodePath.win32.join(windowsRoot, "package.json");
      yield* hostFileSystem.writeFileString(hostManifest, original);

      const result = yield* Effect.gen(function* () {
        const captured = yield* capture(
          selection(selected("workspace", "windows-app", "root-scripts")),
          {
            repositoryRoot: windowsRoot,
          },
        );

        return yield* captured.resolve([]);
      }).pipe(
        Effect.provide(
          Layer.provideMerge(
            Layer.mergeAll(BlueprintResolver.layer, Planner.layer),
            hostLayer,
          ),
        ),
      );

      assert.deepStrictEqual(result.apply.failed, []);
      assert.deepStrictEqual(result.apply.modified, paths("package.json"));
      assert.deepStrictEqual(
        decodeJson(
          result.files.find((file) => file.path === "package.json")?.contents,
        ),
        {
          name: "windows-app",
          scripts: { dev: "vite" },
        },
      );
      assert.strictEqual(
        yield* hostFileSystem.readFileString(hostManifest),
        original,
      );
    }),
  );

  it.effect("should still apply a Plan without an ownership inventory", () =>
    Effect.gen(function* () {
      yield* writeFiles({ [manifest]: '{"name":"@repo/app"}' });
      const planned = yield* plan(app("scripts", "pair"));

      const legacyPlan = new Plan({
        outcomes: planned.outcomes,
        conflicts: planned.conflicts,
        baseline: {
          root: planned.baseline.root,
          paths: planned.baseline.paths,
        },
      });

      const applied = yield* apply(legacyPlan);

      assert.deepStrictEqual(applied.failed, []);
      assert.deepStrictEqual(
        applied.created,
        paths("packages/app/src/a.txt", "packages/app/src/b.txt"),
      );
      assert.deepStrictEqual(applied.modified, paths(manifest));
      assert.deepStrictEqual(decodeJson(yield* readFile(manifest)), {
        name: "@repo/app",
        scripts: { dev: "vite" },
      });
    }).pipe(Effect.provide(testPipeline)),
  );
});

describe("RecipePreviewer", () => {
  const TestLayer = RecipePreviewer.layer.pipe(
    Layer.provide(platform),
    Layer.provide(OfficialCatalogLayer),
  );

  const fileAt =
    (preview: {
      readonly files: ReadonlyArray<{ path: string; contents: string }>;
    }) =>
    (path: string) =>
      preview.files.find((file) => file.path === path)?.contents;

  it.effect(
    "should plan and preview a module when it is supplied outside the built-in registry",
    () => {
      const extra: ModuleDefinition = {
        id: ModuleId.make("package-extra-example"),
        title: "Extra example",
        description: "A contributed file",
        supportedOn: [{ _tag: "kind", kind: TargetKind.make("package") }],
        dependencies: [],
        contributions: [
          {
            _tag: "file",
            path: "{{stack:targetPath}}/extra.txt",
            contents: "from fragment\n",
          },
        ],
      };

      const catalogLayer = officialCatalogLayerWith([
        { targets: [], modules: [extra] },
      ]);

      return Effect.gen(function* () {
        const previews = yield* RecipePreviewer;

        const preview = yield* previews.preview({
          config: new StackConfig({
            name: Schema.NonEmptyString.make("extra-project"),
            runtime: { _tag: "bun" },
          }),
          recipe: {
            targets: [
              {
                target: new TargetIdentity({
                  kind: TargetKind.make("package"),
                  name: "extra",
                }),
                modules: [extra.id],
              },
            ],
          },
        });

        assert.isTrue(
          preview.blueprint.nodes.some(
            (node) =>
              Predicate.isTagged(node, "attached-module") &&
              node.moduleId === extra.id,
          ),
        );
        assert.strictEqual(
          fileAt(preview)("packages/extra/extra.txt"),
          "from fragment\n",
        );
      }).pipe(
        Effect.provide(
          RecipePreviewer.layer.pipe(
            Layer.provide(platform),
            Layer.provide(catalogLayer),
          ),
        ),
      );
    },
  );

  it.effect(
    "should include the provided StackConfig among files sorted by path",
    () =>
      Effect.gen(function* () {
        const previews = yield* RecipePreviewer;

        const input = new StackConfig({
          name: "preview-configuration",
          runtime: { _tag: "node", packageManager: "pnpm" },
          typescript: "7",
        });

        const result = yield* previews.preview({
          config: input,
          recipe: { targets: [] },
        });

        const configuration = result.files.find(
          ({ path }) => path === "stack.effect.json",
        );

        assert.isDefined(configuration);
        assert.strictEqual(configuration.status, "created");

        const decoded = yield* Schema.decodeEffect(
          Schema.fromJsonString(StackConfig),
        )(configuration.contents);

        assert.deepStrictEqual(decoded, input);
        const filePaths = result.files.map(({ path }) => path);
        assert.deepStrictEqual(filePaths, [...filePaths].sort(Order.String));
      }).pipe(Effect.provide(TestLayer)),
  );

  it.effect(
    "should surface ambiguous providers for the preview caller to choose",
    () =>
      Effect.gen(function* () {
        const previews = yield* RecipePreviewer;

        const failure = yield* Effect.flip(
          previews.preview({
            config,
            recipe: {
              targets: [
                {
                  target: new TargetIdentity({
                    kind: TargetKind.make("package"),
                    name: "db",
                  }),
                  modules: [ModuleId.make("todo-repository")],
                },
              ],
            },
          }),
        );

        assert(Predicate.isTagged(failure, "AmbiguousRecipeProvider"));
        assert.deepStrictEqual<ReadonlyArray<string>>(
          failure.requestingModuleIds,
          ["todo-repository"],
        );
        assert.strictEqual(failure.target.toKey(), "package/db");
        assert.strictEqual(failure.capability, "db-sql");
        assert.sameMembers(
          failure.providers.map(({ moduleId }) => moduleId),
          ["sql-sqlite", "sql-postgres"],
        );
      }).pipe(
        Effect.provide(
          RecipePreviewer.layer.pipe(
            Layer.provide(platform),
            Layer.provide(ProviderCatalogLayer),
          ),
        ),
      ),
  );
});
