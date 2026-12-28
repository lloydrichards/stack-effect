import { NodeServices } from "@effect/platform-node";
import { assert, it, layer } from "@effect/vitest";
import { ModuleId } from "@repo/domain/Catalog";
import * as Catalog from "@stack-effect/author";
import { buildCatalog } from "@stack-effect/author/Build";
import {
  type CatalogInput,
  defineModules,
  defineTargets,
  type ModuleInput,
} from "@stack-effect/author/Define";
import { templates } from "@stack-effect/author/Template";
import {
  Effect,
  FileSystem,
  Path,
  PlatformError,
  Predicate,
  Ref,
  Schema,
} from "effect";
import { official } from "./fixtures/official";
import { catalog, root } from "./fixtures/standalone/catalog";
import { acmeTargets } from "./fixtures/standalone/targets";

const packageRoot = new URL("../", import.meta.url);

const goldenUrl = new URL(
  "./fixtures/standalone/golden/catalog.json",
  import.meta.url,
);

const template = templates(new URL("./fixtures/", import.meta.url));

const extraModule = {
  id: "acme-extra",
  title: "Extra",
  description: "An extra module",
  supportedOn: [{ _tag: "kind", kind: "workspace" }],
  dependencies: [],
  contributions: [{ _tag: "file", path: "extra.txt", contents: "extra\n" }],
} satisfies ModuleInput;

const workspace = defineTargets(import.meta.url, [
  {
    kind: "workspace",
    title: "Workspace",
    description: "Workspace",
    contributions: [],
  },
]);

const withModule = (module: ModuleInput): CatalogInput => ({
  targets: [workspace],
  modules: [defineModules(import.meta.url, [module])],
});

for (const hierarchicalField of ["owner", "default", "dependency"] as const) {
  it.effect(
    `should declare hierarchical-name capability when a ${hierarchicalField} identity is nested`,
    Effect.fnUntraced(function* () {
      const input: CatalogInput = {
        targets: [
          defineTargets(import.meta.url, [
            {
              kind: "package",
              title: "Package",
              description: "Package",
              // oxlint-disable-next-line anti-slop/no-conditional-empty-object-spread -- Only the default-name case supplies a defaultName to validate.
              ...(hierarchicalField === "default"
                ? { defaultName: "sdk/client" }
                : {}),
              contributions: [],
            },
          ]),
        ],
        modules: [
          defineModules(import.meta.url, [
            {
              id: "sdk-example",
              title: "SDK",
              description: "SDK",
              supportedOn:
                hierarchicalField === "owner"
                  ? [
                      {
                        _tag: "identity",
                        identity: { kind: "package", name: "sdk/client" },
                      },
                    ]
                  : [{ _tag: "kind", kind: "package" }],
              dependencies:
                hierarchicalField === "dependency"
                  ? [
                      {
                        _tag: "required-target",
                        identity: { kind: "package", name: "sdk/client" },
                      },
                    ]
                  : [],
              contributions: [],
            },
          ]),
        ],
      };

      const result = yield* buildCatalog(input, {
        catalogId: "acme",
        root: packageRoot,
      });

      assert.include(
        result.document.requiredCapabilities,
        "target:hierarchical-name",
      );
    }, Effect.provide(NodeServices.layer)),
  );
}

const buildError = (input: CatalogInput) =>
  Effect.flip(buildCatalog(input, { catalogId: "acme", root: packageRoot }));

const buildFailure = (input: CatalogInput) =>
  buildError(input).pipe(Effect.map((error) => error.issues));

const withUnknownToken = withModule({
  ...extraModule,
  contributions: [
    {
      _tag: "file",
      path: "clean.ts",
      contents: template("./standalone/templates/app/src/greeting.ts"),
    },
    {
      _tag: "file",
      path: "unknown.txt",
      contents: template("./invalid/unknown-token.txt"),
    },
  ],
});

const fromJson = Schema.decodeEffect(Schema.fromJsonString(Schema.Json));

const malformedModules = (definitions: Schema.Json) =>
  // @ts-expect-error Exercise buildCatalog's diagnostics for invalid JavaScript input.
  defineModules(import.meta.url, definitions);

/**
 * A catalog in a temporary directory with a symlink out of it and an alias to
 * it, for checking that locations are compared after resolving symlinks.
 */
const symlinkedCatalog = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const temp = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
  const catalogDir = path.join(temp, "catalog");
  yield* fs.makeDirectory(path.join(temp, "outside"), { recursive: true });
  yield* fs.makeDirectory(catalogDir, { recursive: true });
  yield* fs.writeFileString(path.join(temp, "outside", "o.txt"), "out\n");
  yield* fs.writeFileString(path.join(catalogDir, "..dots.txt"), "in\n");
  yield* fs.symlink(path.join(temp, "outside"), path.join(catalogDir, "link"));
  yield* fs.symlink(catalogDir, path.join(temp, "alias"));
  const source = (yield* path.toFileUrl(path.join(catalogDir, "defs.ts"))).href;
  const local = templates(yield* path.toFileUrl(`${catalogDir}/`));

  const build = (templatePath: string, root: string) =>
    buildCatalog(
      {
        targets: [
          defineTargets(source, [
            {
              kind: "workspace",
              title: "Workspace",
              description: "Root",
              contributions: [],
            },
          ]),
        ],
        modules: [
          defineModules(source, [
            {
              ...extraModule,
              contributions: [
                { _tag: "file", path: "x.txt", contents: local(templatePath) },
              ],
            },
          ]),
        ],
      },
      { catalogId: "acme", root },
    );

  return { build, catalogDir, alias: path.join(temp, "alias") };
});

layer(NodeServices.layer)("buildCatalog", (it) => {
  it.effect(
    "should match the golden v1 document byte for byte when the standalone fixture is built twice",
    Effect.fnUntraced(function* () {
      const fs = yield* FileSystem.FileSystem;
      const first = yield* buildCatalog(catalog, { catalogId: "acme", root });

      const second = yield* buildCatalog(catalog, {
        catalogId: "acme",
        root,
      });

      const golden = yield* fs.readFileString(
        yield* (yield* Path.Path).fromFileUrl(goldenUrl),
      );

      assert.strictEqual(first.json, golden);
      assert.strictEqual(second.json, first.json);
    }),
  );

  it.effect(
    "should embed template bytes exactly when a template has a BOM or no final newline",
    Effect.fnUntraced(function* () {
      const { document } = yield* buildCatalog(catalog, {
        catalogId: "acme",
        root,
      });

      const contents = [...document.targets, ...document.modules]
        .flatMap((definition) => definition.contributions)
        .flatMap((contribution) =>
          Predicate.isTagged(contribution, "file")
            ? [[contribution.path, contribution.contents] as const]
            : [],
        );

      const byPath = new Map(contents);
      assert.isTrue(
        byPath.get("{{stack:targetPath}}/src/main.ts")?.startsWith("﻿"),
      );
      assert.isFalse(byPath.get("README.md")?.endsWith("\n"));
    }),
  );

  it.effect(
    "should return provenance beside the document when definitions use templates",
    Effect.fnUntraced(function* () {
      const { json, provenance } = yield* buildCatalog(catalog, {
        catalogId: "acme",
        root,
      });

      assert.deepStrictEqual(provenance, [
        {
          subject: { _tag: "target", kind: "workspace" },
          source: "targets.ts",
          templates: [
            {
              contribution: 0,
              field: "contents",
              contributionPath: "package.json",
              template: "templates/workspace/package.json",
            },
          ],
        },
        {
          subject: { _tag: "target", kind: "app" },
          source: "targets.ts",
          templates: [
            {
              contribution: 0,
              field: "contents",
              contributionPath: "{{stack:targetPath}}/src/main.ts",
              template: "templates/app/src/main.ts",
            },
          ],
        },
        {
          subject: { _tag: "module", id: "acme-workspace-readme" },
          source: "modules.ts",
          templates: [
            {
              contribution: 0,
              field: "contents",
              contributionPath: "README.md",
              template: "templates/workspace/README.md",
            },
          ],
        },
        {
          subject: { _tag: "module", id: "acme-app-greeting" },
          source: "modules.ts",
          templates: [
            {
              contribution: 0,
              field: "contents",
              contributionPath: "{{stack:targetPath}}/src/greeting.ts",
              template: "templates/app/src/greeting.ts",
            },
          ],
        },
      ]);
      assert.notInclude(json, "templates/");
      assert.notInclude(json, "modules.ts");
    }),
  );

  it.effect(
    "should name the definition and source when a module references a missing module",
    Effect.fnUntraced(function* () {
      const issues = yield* buildFailure(
        withModule({
          ...extraModule,
          dependencies: [
            {
              _tag: "required-module",
              target: { kind: "workspace", name: "" },
              moduleId: "acme-missing",
            },
          ],
        }),
      );

      assert.deepStrictEqual(issues, [
        {
          subject: { _tag: "module", id: "acme-extra" },
          code: "missing-reference",
          message: "Module acme-extra references missing module acme-missing",
          sources: ["test/Build.test.ts"],
        },
      ]);
    }),
  );

  it.effect(
    "should name only the templates that use it when a module uses an unknown token",
    Effect.fnUntraced(function* () {
      const issues = yield* buildFailure(withUnknownToken);
      assert.deepStrictEqual(issues, [
        {
          subject: { _tag: "module", id: "acme-extra" },
          code: "unsupported-capability",
          message:
            "Module acme-extra uses unsupported capability token:acmeToken",
          sources: ["test/Build.test.ts"],
          template: "test/fixtures/invalid/unknown-token.txt",
        },
      ]);
    }),
  );

  it.effect(
    "should publish Finalize scripts only when finalizeScripts is allow",
    Effect.fnUntraced(function* () {
      const input = withModule({
        ...extraModule,
        scripts: [{ label: "Install", command: "bun install" }],
      });

      const issues = yield* buildFailure(input);
      assert.deepStrictEqual(issues, [
        {
          subject: { _tag: "module", id: "acme-extra" },
          code: "finalize-script",
          message:
            'Module acme-extra declares Finalize scripts; pass finalizeScripts: "allow" to publish them',
          sources: ["test/Build.test.ts"],
        },
      ]);

      const allowed = yield* buildCatalog(input, {
        catalogId: "acme",
        root: packageRoot,
        finalizeScripts: "allow",
      });

      assert.strictEqual(allowed.document.modules[0]?.scripts?.length, 1);
    }),
  );

  it.effect(
    "should report every missing template before checking references when templates are missing",
    Effect.fnUntraced(function* () {
      const issues = yield* buildFailure(
        withModule({
          ...extraModule,
          dependencies: [
            {
              _tag: "required-module",
              target: { kind: "workspace", name: "" },
              moduleId: "acme-missing",
            },
          ],
          contributions: [
            {
              _tag: "file",
              path: "a.txt",
              contents: template("./invalid/missing-a.txt"),
            },
            {
              _tag: "file",
              path: "b.txt",
              contents: template("./invalid/missing-b.txt"),
            },
          ],
        }),
      );

      assert.deepStrictEqual(
        issues.map(({ code, message, sources, template }) => ({
          code,
          message,
          sources,
          template,
        })),
        [
          {
            code: "missing-template",
            message:
              "Module acme-extra contribution 0 contents template was not found",
            sources: ["test/Build.test.ts"],
            template: "test/fixtures/invalid/missing-a.txt",
          },
          {
            code: "missing-template",
            message:
              "Module acme-extra contribution 1 contents template was not found",
            sources: ["test/Build.test.ts"],
            template: "test/fixtures/invalid/missing-b.txt",
          },
        ],
      );
    }),
  );

  it.effect(
    "should report an invalid shape for the target when a target has a field outside v1",
    Effect.fnUntraced(function* () {
      const acmeApp = acmeTargets.definitions[1];
      assert.isDefined(acmeApp);
      const target = { ...acmeApp, kind: "acme-extra-target", extra: true };

      const issues = yield* buildFailure({
        targets: [...catalog.targets, defineTargets(import.meta.url, [target])],
        modules: catalog.modules,
      });

      assert.deepStrictEqual(
        issues.map(({ subject, code, sources }) => ({
          subject,
          code,
          sources,
        })),
        [
          {
            subject: { _tag: "target", kind: "acme-extra-target" },
            code: "invalid-shape",
            sources: ["test/Build.test.ts"],
          },
        ],
      );
    }),
  );

  it.effect.each([
    {
      condition: "a module has no id",
      definitions: [{ title: "No id" }],
      subject: "(unnamed module 1 in test/Build.test.ts)",
    },
    {
      condition: "a module has no contributions",
      definitions: [
        {
          id: "acme-bare",
          title: "t",
          description: "d",
          supportedOn: [],
          dependencies: [],
        },
      ],
      subject: "acme-bare",
    },
    {
      condition: "a module has a null contribution",
      definitions: [
        {
          id: "acme-null",
          title: "t",
          description: "d",
          supportedOn: [],
          dependencies: [],
          contributions: [null],
        },
      ],
      subject: "acme-null",
    },
    {
      condition: "a module id is not a string",
      definitions: [{ id: 7, title: "t" }],
      subject: "(unnamed module 1 in test/Build.test.ts)",
    },
    {
      condition: "a contribution names a template without its tag",
      definitions: [
        {
          ...extraModule,
          id: "acme-ref",
          contributions: [
            {
              _tag: "file",
              path: "x.txt",
              contents: {
                url: template("./standalone/templates/app/src/greeting.ts").url,
              },
            },
          ],
        },
      ],
      subject: "acme-ref",
    },
    {
      condition: "a template reference has no url string",
      definitions: [
        {
          ...extraModule,
          id: "acme-ref",
          contributions: [
            {
              _tag: "file",
              path: "x.txt",
              contents: { _tag: "TemplateRef", url: 7 },
            },
          ],
        },
      ],
      subject: "acme-ref",
    },
    {
      condition: "a module is null",
      definitions: [null],
      subject: "(unnamed module 1 in test/Build.test.ts)",
    },
    {
      condition: "the definitions are an object instead of an array",
      definitions: {},
      subject: "(unnamed module 1 in test/Build.test.ts)",
    },
  ] satisfies ReadonlyArray<{
    condition: string;
    definitions: Schema.Json;
    subject: string;
  }>)(
    "should report an invalid shape instead of crashing when $condition",
    Effect.fnUntraced(function* ({ definitions, subject }) {
      const issues = yield* buildFailure({
        targets: catalog.targets,
        modules: [malformedModules(definitions)],
      });

      assert.deepStrictEqual(
        issues.map(({ subject, code, sources }) => ({
          subject,
          code,
          sources,
        })),
        [
          {
            subject: { _tag: "module", id: subject },
            code: "invalid-shape",
            sources: ["test/Build.test.ts"],
          },
        ],
      );
    }),
  );

  it.effect(
    "should reject the root when it is a relative path",
    Effect.fnUntraced(function* () {
      const error = yield* Effect.flip(
        buildCatalog(catalog, { catalogId: "acme", root: "./relative/" }),
      );

      assert.deepStrictEqual(error.issues, [
        {
          subject: { _tag: "document" },
          code: "invalid-options",
          message: "root ./relative/ is not a file URL or absolute path",
          sources: [],
        },
      ]);
    }),
  );

  it.effect(
    "should reject the root when it is a URL outside the file scheme",
    Effect.fnUntraced(function* () {
      const error = yield* Effect.flip(
        buildCatalog(catalog, {
          catalogId: "acme",
          root: "https://example.com/catalog/",
        }),
      );

      assert.deepStrictEqual(
        error.issues.map(({ code, message }) => ({ code, message })),
        [
          {
            code: "invalid-options",
            message:
              "root https://example.com/catalog/ is not a file URL or absolute path",
          },
        ],
      );
    }),
  );

  it.effect.each(["./does-not-exist/", "./package.json"])(
    "should reject %s as a catalog root because it is not a directory",
    Effect.fnUntraced(function* (location) {
      const root = new URL(location, packageRoot);

      const error = yield* Effect.flip(
        buildCatalog(catalog, { catalogId: "acme", root }),
      );

      assert.deepStrictEqual(error.issues, [
        {
          subject: { _tag: "document" },
          code: "invalid-options",
          message: `root ${root.href} is not an existing directory`,
          sources: [],
        },
      ]);
    }),
  );

  it.effect(
    "should reject a definition source when it is not a file URL or absolute path",
    Effect.fnUntraced(function* () {
      const issues = yield* buildFailure({
        targets: catalog.targets,
        modules: [{ source: "hand-written.ts", definitions: [extraModule] }],
      });

      assert.deepStrictEqual(issues, [
        {
          subject: { _tag: "document" },
          code: "invalid-options",
          message:
            "Definition source hand-written.ts is not a file URL or absolute path",
          sources: [],
        },
      ]);
    }),
  );

  it.effect(
    "should reject a definition source when it is outside the catalog root",
    Effect.fnUntraced(function* () {
      const issues = yield* buildFailure({
        targets: catalog.targets,
        modules: [defineModules("file:///elsewhere/a.ts", [extraModule])],
      });

      assert.deepStrictEqual(issues, [
        {
          subject: { _tag: "document" },
          code: "invalid-options",
          message:
            "Definition source file:///elsewhere/a.ts is outside the catalog root",
          sources: [],
        },
      ]);
    }),
  );

  it.effect(
    "should build the same output when the root is an absolute path instead of a file URL",
    Effect.fnUntraced(function* () {
      const path = yield* Path.Path;

      const fromPath = yield* buildCatalog(catalog, {
        catalogId: "acme",
        root: yield* path.fromFileUrl(root),
      });

      const fromUrl = yield* buildCatalog(catalog, {
        catalogId: "acme",
        root,
      });

      assert.strictEqual(fromPath.json, fromUrl.json);
      assert.deepStrictEqual(fromPath.provenance, fromUrl.provenance);
    }),
  );

  it.effect(
    "should reject templates when they are not readable UTF-8 files in root",
    Effect.fnUntraced(function* () {
      const issues = yield* buildFailure(
        withModule({
          ...extraModule,
          contributions: [
            {
              _tag: "file",
              path: "utf8.txt",
              contents: template("./invalid/invalid-utf8.txt"),
            },
            {
              _tag: "file",
              path: "dir.txt",
              contents: template("./invalid"),
            },
            {
              _tag: "file",
              path: "outside.txt",
              contents: { _tag: "TemplateRef", url: "file:///elsewhere.txt" },
            },
          ],
        }),
      );

      assert.deepStrictEqual(
        issues.map(({ code, message, template }) => ({
          code,
          message,
          template,
        })),
        [
          {
            code: "invalid-template",
            message:
              "Module acme-extra contribution 0 contents template is not valid UTF-8",
            template: "test/fixtures/invalid/invalid-utf8.txt",
          },
          {
            code: "invalid-template",
            message:
              "Module acme-extra contribution 1 contents template is not a file",
            template: "test/fixtures/invalid",
          },
          {
            code: "invalid-template",
            message:
              "Module acme-extra contribution 2 contents template is outside the catalog root",
            template: "file:///elsewhere.txt",
          },
        ],
      );
    }),
  );

  it.effect(
    "should report an unknown token inline and in its template when both use it",
    Effect.fnUntraced(function* () {
      const issues = yield* buildFailure(
        withModule({
          ...extraModule,
          contributions: [
            {
              _tag: "file",
              path: "{{stack:acmeToken}}.txt",
              contents: template("./invalid/unknown-token.txt"),
            },
          ],
        }),
      );

      assert.deepStrictEqual(
        issues.map((issue) => issue.template),
        [undefined, "test/fixtures/invalid/unknown-token.txt"],
      );
    }),
  );

  it.effect(
    "should report every shape error in one issue when a definition has several",
    Effect.fnUntraced(function* () {
      const definition = yield* fromJson(
        '{"id":"acme-shapes","title":1,"description":2,"supportedOn":[],"dependencies":[],"contributions":[],"junk":true}',
      );

      const issues = yield* buildFailure({
        targets: catalog.targets,
        modules: [malformedModules([definition])],
      });

      assert.lengthOf(issues, 1);

      for (const key of ["title", "description", "junk"])
        assert.include(issues[0]?.message, `["${key}"]`);
    }),
  );

  it.effect(
    "should reject a template when a symlink resolves it outside the root",
    Effect.fnUntraced(function* () {
      const { build, catalogDir } = yield* symlinkedCatalog;
      const error = yield* Effect.flip(build("./link/o.txt", catalogDir));
      assert.deepStrictEqual(
        error.issues.map(({ code, message }) => ({ code, message })),
        [
          {
            code: "invalid-template",
            message:
              "Module acme-extra contribution 0 contents template is outside the catalog root",
          },
        ],
      );
    }),
  );

  it.effect(
    "should accept a template inside the root when its name starts with two dots",
    Effect.fnUntraced(function* () {
      const { build, catalogDir } = yield* symlinkedCatalog;
      const dotted = yield* build("./..dots.txt", catalogDir);
      assert.strictEqual(
        dotted.provenance.at(-1)?.templates[0]?.template,
        "..dots.txt",
      );
    }),
  );

  it.effect(
    "should build the same output when the root is reached through a symlink",
    Effect.fnUntraced(function* () {
      const { alias, build, catalogDir } = yield* symlinkedCatalog;
      const direct = yield* build("./..dots.txt", catalogDir);
      const aliased = yield* build("./..dots.txt", alias);
      assert.strictEqual(aliased.json, direct.json);
      assert.deepStrictEqual(aliased.provenance, direct.provenance);
    }),
  );

  it.effect(
    "should reject a template that names the catalog root or its parent directory",
    Effect.fnUntraced(function* () {
      const { build, catalogDir } = yield* symlinkedCatalog;

      for (const templatePath of ["./", "../"]) {
        const error = yield* Effect.flip(build(templatePath, catalogDir));
        assert.deepStrictEqual(
          error.issues.map(({ code, message }) => ({ code, message })),
          [
            {
              code: "invalid-template",
              message:
                "Module acme-extra contribution 0 contents template is outside the catalog root",
            },
          ],
        );
      }
    }),
  );

  it.effect(
    "should report a template that exists but cannot be read",
    Effect.fnUntraced(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { build, catalogDir } = yield* symlinkedCatalog;
      const statDenied = path.join(catalogDir, "stat-denied.txt");
      const readDenied = path.join(catalogDir, "read-denied.txt");
      yield* fs.writeFileString(statDenied, "secret\n");
      yield* fs.writeFileString(readDenied, "secret\n");
      const fired = yield* Ref.make<ReadonlyArray<string>>([]);

      const deny = (method: "stat" | "readFile", file: string) =>
        Ref.update(fired, (methods) => [...methods, method]).pipe(
          Effect.andThen(
            PlatformError.systemError({
              _tag: "PermissionDenied",
              module: "FileSystem",
              method,
              description: "injected fault",
              pathOrDescriptor: file,
            }),
          ),
        );

      const denying = FileSystem.FileSystem.of({
        ...fs,
        stat: Effect.fn("FileSystem.FileSystem.stat")((file) =>
          file === statDenied ? deny("stat", file) : fs.stat(file),
        ),
        readFile: Effect.fn("FileSystem.FileSystem.readFile")((file) =>
          file === readDenied ? deny("readFile", file) : fs.readFile(file),
        ),
      });

      for (const templatePath of ["./stat-denied.txt", "./read-denied.txt"]) {
        const error = yield* Effect.flip(
          build(templatePath, catalogDir).pipe(
            Effect.provideService(FileSystem.FileSystem, denying),
          ),
        );

        assert.deepStrictEqual(
          error.issues.map(({ code, message }) => ({ code, message })),
          [
            {
              code: "missing-template",
              message:
                "Module acme-extra contribution 0 contents template could not be read",
            },
          ],
        );
      }

      assert.deepStrictEqual(yield* Ref.get(fired), ["stat", "readFile"]);
    }),
  );

  it.effect(
    "should attribute an unknown token to each module that uses it inline or in a template",
    Effect.fnUntraced(function* () {
      // Sources are labels; the inline module's file need not exist.
      const inlineSource = new URL(
        "./fixtures/invalid/inline-modules.ts",
        import.meta.url,
      );

      const issues = yield* buildFailure({
        targets: catalog.targets,
        modules: [
          ...catalog.modules,
          defineModules(import.meta.url, [
            {
              ...extraModule,
              id: "acme-templated",
              contributions: [
                {
                  _tag: "file",
                  path: "unknown.txt",
                  contents: template("./invalid/unknown-token.txt"),
                },
              ],
            },
          ]),
          defineModules(inlineSource, [
            {
              ...extraModule,
              id: "acme-inline",
              contributions: [
                {
                  _tag: "file",
                  path: "{{stack:acmeToken}}.txt",
                  contents: "inline\n",
                },
              ],
            },
          ]),
        ],
      });

      assert.deepStrictEqual(
        issues.map(({ subject, sources, template }) => ({
          subject,
          sources,
          template,
        })),
        [
          {
            subject: { _tag: "module", id: "acme-templated" },
            sources: ["test/Build.test.ts"],
            template: "test/fixtures/invalid/unknown-token.txt",
          },
          {
            subject: { _tag: "module", id: "acme-inline" },
            sources: ["test/fixtures/invalid/inline-modules.ts"],
            template: undefined,
          },
        ],
      );
    }),
  );

  it.effect(
    "should declare a template capability only when a definition uses it",
    Effect.fnUntraced(function* () {
      const plain = yield* buildCatalog(withModule(extraModule), {
        catalogId: "acme",
        root: packageRoot,
      });

      const conditional = yield* buildCatalog(
        withModule({
          ...extraModule,
          contributions: [
            {
              _tag: "file",
              path: "extra.txt",
              when: "telemetryLogs",
              existingOnly: true,
              previousContents:
                "{{stack:#if telemetryTraces}}older{{stack:/if}}",
              contents:
                "{{stack:#if module=acme-extra}}yes{{stack:/if}}{{stack:#if telemetryMetrics}} metrics{{stack:/if}}\n",
            },
          ],
        }),
        { catalogId: "acme", root: packageRoot },
      );

      for (const capability of [
        "contribution:when",
        "contribution:existing-only",
        "contribution:previous-contents",
        "condition:telemetryTraces",
        "condition:module",
        "condition:telemetryLogs",
        "condition:telemetryMetrics",
      ]) {
        assert.notInclude(plain.document.requiredCapabilities, capability);
        assert.include(conditional.document.requiredCapabilities, capability);
      }

      assert.notInclude(
        conditional.document.requiredCapabilities,
        "condition:telemetryEnabled",
      );
    }),
  );

  it.effect(
    "should reject the options when catalogId is empty",
    Effect.fnUntraced(function* () {
      const error = yield* Effect.flip(
        buildCatalog(withModule(extraModule), {
          catalogId: "",
          root: packageRoot,
        }),
      );

      assert.deepStrictEqual(error.issues, [
        {
          subject: { _tag: "document" },
          code: "invalid-options",
          message: "catalogId must be a non-empty string",
          sources: [],
        },
      ]);
      const path = yield* Path.Path;

      const empty = Catalog.define(
        "",
        {
          requires: ["official"],
          official: Effect.die("loaded Official for an empty catalog ID"),
        },
        Effect.void,
      );

      const programmatic = yield* Effect.flip(
        empty.pipe(
          Effect.provideService(
            Catalog.BuildRoot,
            yield* path.fromFileUrl(packageRoot),
          ),
        ),
      );

      assert.deepEqual(programmatic.issues, error.issues);
      assert.strictEqual(
        error.message,
        "Catalog build failed:\n  catalogId must be a non-empty string",
      );
    }),
  );

  it.effect(
    "should prefix each issue with its sources and template when the error is formatted",
    Effect.fnUntraced(function* () {
      const unknownToken = yield* buildError(withUnknownToken);
      assert.strictEqual(
        unknownToken.message,
        "Catalog build failed:\n  test/Build.test.ts template test/fixtures/invalid/unknown-token.txt: Module acme-extra uses unsupported capability token:acmeToken",
      );

      const duplicate = yield* buildError({
        ...catalog,
        modules: [
          ...catalog.modules,
          defineModules(import.meta.url, [
            { ...extraModule, id: "acme-workspace-readme" },
          ]),
        ],
      });

      assert.include(
        duplicate.message,
        "\n  test/fixtures/standalone/modules.ts, test/Build.test.ts: Duplicate module ID acme-workspace-readme",
      );
    }),
  );
});

const extAuth: ModuleInput = {
  id: "ext-auth",
  title: "Auth",
  description: "Adds auth to the official server",
  supportedOn: [{ _tag: "kind", kind: "server" }],
  dependencies: [
    {
      _tag: "required-module",
      target: { kind: "server", name: "" },
      moduleId: "server-http",
    },
  ],
  contributions: [
    {
      _tag: "file",
      path: "{{stack:targetPath}}/src/auth.ts",
      contents: "auth\n",
    },
  ],
};

const extension: CatalogInput = {
  targets: [],
  modules: [defineModules(import.meta.url, [extAuth])],
};

const issuesOf = (
  options: Parameters<typeof buildCatalog>[1],
  input: CatalogInput = extension,
) =>
  Effect.flip(buildCatalog(input, options)).pipe(
    Effect.map((error) => error.issues),
  );

layer(NodeServices.layer)("buildCatalog requires", (it) => {
  it.effect(
    "should publish only its own definitions when official references are checked",
    Effect.fnUntraced(function* () {
      const { document } = yield* buildCatalog(extension, {
        catalogId: "ext",
        root: packageRoot,
        requires: ["official"],
        official,
      });

      assert.deepStrictEqual(document.requires, ["official"]);
      assert.deepStrictEqual(document.targets, []);
      assert.deepStrictEqual(
        document.modules.map((module) => module.id),
        ["ext-auth"],
      );
    }),
  );

  it.effect(
    "should report the unresolved official references when official is not required",
    Effect.fnUntraced(function* () {
      const issues = yield* issuesOf({ catalogId: "ext", root: packageRoot });

      assert.deepStrictEqual(
        issues.map(({ subject, code, message }) => ({
          subject,
          code,
          message,
        })),
        [
          {
            subject: { _tag: "module", id: "ext-auth" },
            code: "missing-reference",
            message: "Module ext-auth references missing target server",
          },
          {
            subject: { _tag: "module", id: "ext-auth" },
            code: "missing-reference",
            message: "Module ext-auth references missing target server",
          },
          {
            subject: { _tag: "module", id: "ext-auth" },
            code: "missing-reference",
            message: "Module ext-auth references missing module server-http",
          },
        ],
      );
    }),
  );

  it.effect.each([
    {
      condition: "official is required but not supplied",
      options: { catalogId: "ext", requires: ["official"] },
      message:
        'requires: ["official"] needs the official catalog document as `official`; load it with loadOfficialCatalog',
    },
    {
      condition: "the supplied document is not the official catalog",
      // It holds the referenced definitions, so only its identity is wrong.
      options: {
        catalogId: "ext",
        requires: ["official"],
        official: { ...official, catalogId: "acme" },
      },
      message:
        "official must be the official catalog (catalogId stack-effect-official), not acme",
    },
    {
      condition: "official is supplied but not required",
      options: { catalogId: "ext", official },
      message:
        'official is only used with requires: ["official"]; remove it or declare the dependency',
    },
    {
      condition: "the catalog requires its own official source",
      options: { catalogId: "official", requires: ["official"], official },
      message: "A catalog cannot require its own source",
    },
  ] satisfies ReadonlyArray<{
    readonly condition: string;
    readonly options: Omit<Parameters<typeof buildCatalog>[1], "root">;
    readonly message: string;
  }>)(
    "should reject the options when $condition",
    Effect.fnUntraced(function* ({ options, message }) {
      const issues = yield* issuesOf({ ...options, root: packageRoot });

      assert.deepStrictEqual(issues, [
        {
          subject: { _tag: "document" },
          code: "invalid-options",
          message,
          sources: [],
        },
      ]);
    }),
  );

  it.effect(
    "should reject the extension's own Finalize scripts when it requires official without allowing scripts",
    Effect.fnUntraced(function* () {
      const issues = yield* issuesOf(
        {
          catalogId: "ext",
          root: packageRoot,
          requires: ["official"],
          official,
        },
        {
          targets: [],
          modules: [
            defineModules(import.meta.url, [
              {
                ...extAuth,
                scripts: [{ label: "Seed", command: "bun run seed" }],
              },
            ]),
          ],
        },
      );

      // The official module's own script is trusted and not reported.
      assert.deepStrictEqual(
        issues.map(({ subject, code }) => ({ subject, code })),
        [
          {
            subject: { _tag: "module", id: "ext-auth" },
            code: "finalize-script",
          },
        ],
      );
    }),
  );

  it.effect(
    "should publish the extension's Finalize scripts when it requires official and allows scripts",
    Effect.fnUntraced(function* () {
      const { document } = yield* buildCatalog(
        {
          targets: [],
          modules: [
            defineModules(import.meta.url, [
              {
                ...extAuth,
                scripts: [{ label: "Seed", command: "bun run seed" }],
              },
            ]),
          ],
        },
        {
          catalogId: "ext",
          root: packageRoot,
          requires: ["official"],
          official,
          finalizeScripts: "allow",
        },
      );

      assert.deepStrictEqual(
        document.modules.map(({ id, scripts }) => ({
          id,
          commands: scripts?.map(({ command }) => command),
        })),
        [{ id: ModuleId.make("ext-auth"), commands: ["bun run seed"] }],
      );
    }),
  );
});

layer(NodeServices.layer)("entry loading", (it) => {
  it.effect(
    "builds the same cached catalog from two entry directories before its publisher layer opens files",
    Effect.fnUntraced(function* () {
      const entries = ["registry.ts", "preview/registry.ts"];
      yield* Effect.promise(() => import("./fixtures/roots/src/registry"));

      const builds = yield* Effect.forEach(
        entries,
        (name) =>
          Catalog.buildEntry(
            new URL(`./fixtures/roots/src/${name}`, import.meta.url),
          ),
        { concurrency: "unbounded" },
      );

      const contents = builds.map(({ document }) =>
        document.targets[0]?.contributions.map(
          (c) => Predicate.isTagged(c, "file") && c.contents,
        ),
      );

      assert.deepEqual(contents, [
        ["outer\n", "outer\n"],
        ["inner\n", "inner\n"],
      ]);
    }),
  );
  it.effect(
    "identifies the entry and missing BuildRoot when an entry omits its root layer",
    Effect.fnUntraced(function* () {
      const error = yield* Effect.flip(
        Catalog.buildEntry(
          new URL("./fixtures/roots/src/unprovided.ts", import.meta.url),
        ),
      );

      assert.equal(error._tag, "CatalogBuildError");
      assert.include(error.message, "unprovided.ts");
      assert.include(error.message, "BuildRoot");
    }),
  );
  it.effect.each([
    { file: "invalid.ts", source: 'export default "not a catalog"' },
    {
      file: "unrelated.ts",
      source: `import { Effect } from "${import.meta.resolve("effect")}"; export default Effect.void`,
    },
  ])(
    "reports $file when its default export is not a catalog",
    Effect.fnUntraced(function* ({ file, source }) {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const entry = path.join(yield* fs.makeTempDirectoryScoped(), file);
      yield* fs.writeFileString(entry, source);

      const error = yield* Effect.flip(Catalog.buildEntry(entry));
      assert.equal(error._tag, "CatalogBuildError");
      assert.include(error.message, file);
    }),
  );
  it.effect(
    "preserves a publisher failure on define and locates it at the file boundary",
    Effect.fnUntraced(function* () {
      const { default: entry, failure } = yield* Effect.promise(
        () => import("./fixtures/roots/src/failed"),
      );

      const original = yield* entry.pipe(
        Effect.provideService(Catalog.EntryDirectory, "/"),
        Effect.flip,
      );

      assert.strictEqual(original, failure);

      const error = yield* Effect.flip(
        Catalog.buildEntry(
          new URL("./fixtures/roots/src/failed.ts", import.meta.url),
        ),
      );

      assert.equal(error._tag, "CatalogBuildError");
      assert.include(error.message, "failed.ts");
      assert.include(error.message, failure.message);
    }),
  );
});

layer(NodeServices.layer)("build errors", (it) => {
  it("identifies the owner, destination and runtime of a failed renderer in the printed diagnostic", () => {
    const error = new Catalog.CatalogBuildError({
      issues: [
        {
          subject: { _tag: "module", id: "vite" },
          sources: ["registry.ts"],
          destination: "generated/config.json",
          runtime: "deno",
          code: "file-generation-failed",
          message: "preset unavailable",
        },
      ],
    });

    for (const part of [
      "vite",
      "generated/config.json",
      "deno",
      "preset unavailable",
    ])
      assert.include(error.message, part);
  });
  it.effect(
    "retains located file failures when decoded through the public error schema",
    Effect.fnUntraced(function* () {
      const issue: Catalog.CatalogBuildIssue = {
        subject: { _tag: "module", id: "docs" },
        code: "missing-template",
        message: "cannot read",
        sources: ["docs.ts"],
        template: "templates/RUN.md",
        destination: "RUN.md",
        runtime: "deno",
        cause: { path: "templates/RUN.md" },
      };

      const error = yield* Schema.decodeEffect(Catalog.CatalogBuildError)({
        _tag: "CatalogBuildError",
        issues: [issue],
      });

      assert.deepEqual(error.issues, [issue]);
    }),
  );
});
