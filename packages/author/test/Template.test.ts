import { NodeServices } from "@effect/platform-node";
import { assert, describe, it, layer } from "@effect/vitest";
import * as Catalog from "@stack-effect/author";
import { templates } from "@stack-effect/author/Template";
import {
  Context,
  Effect,
  FileSystem,
  Path,
  pipe,
  Predicate,
  Ref,
  Schema,
  Tuple,
} from "effect";
import { build, root, target } from "./fixtures/catalog";

const templateContents = Effect.fnUntraced(function* (relative: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  return yield* fs.readFileString(path.join(root, "fixtures", relative));
});

layer(NodeServices.layer)("published contributions", (it) => {
  it.effect(
    "copies a tree in relative path order and keeps each source beside its contribution",
    Effect.fnUntraced(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* fs.makeTempDirectoryScoped({ directory: root });
      const source = path.relative(root, dir);
      const files = [".config", "a.txt", "a/nested.txt", "z.txt"];

      yield* fs.makeDirectory(path.join(dir, "a"));
      yield* Effect.forEach(files.toReversed(), (name) =>
        fs.writeFileString(path.join(dir, name), name + "\r\n"),
      );

      const publish = (edits: ReadonlyArray<Catalog.Edit>) =>
        build(
          Catalog.target({
            kind: "app",
            title: "App",
            description: "Application",
            contributions: [
              Catalog.file("first.txt", "first"),
              ...Catalog.when(Catalog.User.runtime.is("bun"), edits),
              Catalog.file("last.txt", "last"),
            ],
          }),
        );

      const options = { conflictOnModify: true };

      const expected = yield* publish(
        files.map((name) =>
          Catalog.copy(source + "/" + name, Catalog.targetPath(name), options),
        ),
      );

      const actual = yield* publish([
        Catalog.copyAll("./" + source + "/", options),
      ]);

      assert.equal(actual.json, expected.json);
      assert.deepEqual(actual.provenance, expected.provenance);
    }),
  );

  it.effect(
    "copies only the selected files in declaration order with a shared overwrite policy",
    Effect.fnUntraced(function* () {
      const files = ["roots/label.txt", "greeting/templates/hello.ts"] as const;

      const { document, provenance } = yield* build(
        Catalog.target({
          kind: "app",
          title: "App",
          description: "Application",
          contributions: Catalog.copyFiles("fixtures", files, {
            createOnly: true,
          }),
        }),
      );

      assert.deepEqual(document.targets[0]?.contributions, [
        {
          _tag: "file",
          path: Catalog.targetPath(files[0]),
          contents: yield* templateContents(files[0]),
          createOnly: true,
        },
        {
          _tag: "file",
          path: Catalog.targetPath(files[1]),
          contents: yield* templateContents(files[1]),
          createOnly: true,
        },
      ]);
      assert.deepEqual(
        provenance[0]?.templates.map((t) => t.template),
        files.map((name) => "fixtures/" + name),
      );
    }),
  );

  it.effect(
    "rejects an empty directory and refuses to follow links during discovery",
    Effect.fnUntraced(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* fs.makeTempDirectoryScoped({ directory: root });
      const source = path.relative(root, dir);

      const publish = build(
        Catalog.target({
          kind: "app",
          title: "App",
          description: "Application",
          contributions: [Catalog.copyAll(source)],
        }),
      );

      const empty = yield* Effect.flip(publish);
      assert.include(empty.message, "contains no files");
      yield* fs.symlink(
        path.join(root, "fixtures/roots/label.txt"),
        path.join(dir, "link.txt"),
      );

      const linked = yield* Effect.flip(publish);
      assert.include(linked.message, "link.txt");
      assert.deepInclude(linked.issues[0], {
        code: "invalid-template",
        template: source,
      });
    }),
  );

  it.effect(
    "reports invalid paths and missing selections alongside invalid discovered templates",
    Effect.fnUntraced(function* () {
      const app = Catalog.target({
        kind: "app",
        title: "App",
        description: "Application",
        contributions: [
          Catalog.copyAll("fixtures/invalid"),
          Catalog.copyAll("../src"),
          ...Catalog.copyFiles("fixtures", [
            "../Template.test.ts",
            "missing.ts",
          ]),
        ],
      });

      const error = yield* Effect.flip(build(app));
      assert.sameMembers(
        error.issues.map((issue) => issue.template),
        [
          "fixtures/invalid/invalid-utf8.txt",
          "../src",
          "fixtures/../Template.test.ts",
          "fixtures/missing.ts",
        ],
      );
    }),
  );

  it.effect(
    "renders files from features that require different publisher services",
    Effect.fnUntraced(function* () {
      class Greeting extends Context.Service<Greeting, string>()(
        "test/Greeting",
      ) {}

      class Farewell extends Context.Service<Farewell, string>()(
        "test/Farewell",
      ) {}

      const greeting = Catalog.target({
        kind: "greeting",
        title: "Greeting",
        description: "Welcome message",
        contributions: [Catalog.file("hello.txt", Effect.service(Greeting))],
      });

      const farewell = Catalog.target({
        kind: "farewell",
        title: "Farewell",
        description: "Closing message",
        contributions: [Catalog.file("bye.txt", Effect.service(Farewell))],
      });

      const features = Tuple.make(greeting, farewell);

      const { document } = yield* build(
        Effect.all(features, { discard: true }),
        { order: "declaration" },
      ).pipe(
        Effect.provideService(Greeting, "Hello"),
        Effect.provideService(Farewell, "Goodbye"),
      );

      assert.deepEqual(
        document.targets.flatMap((entry) => entry.contributions),
        [
          { _tag: "file", path: "hello.txt", contents: "Hello" },
          { _tag: "file", path: "bye.txt", contents: "Goodbye" },
        ],
      );
    }),
  );

  it.effect(
    "leaves the target path and package name for the consumer to resolve",
    Effect.fnUntraced(function* () {
      const app = Catalog.target({
        kind: "app",
        title: "App",
        description: "An application",
        contributions: [
          Catalog.file(Catalog.targetPath("name.txt"), Catalog.packageName),
        ],
      });

      const { document } = yield* build(app);

      assert.deepEqual(document.targets[0]?.contributions, [
        {
          _tag: "file",
          path: "{{stack:targetPath}}/name.txt",
          contents: "{{stack:packageName}}",
        },
      ]);
    }),
  );

  it.effect(
    "embeds both versions of a copied file and records their template paths",
    Effect.fnUntraced(function* () {
      const current = "fixtures/greeting/templates/hello.ts";
      const previous = "fixtures/roots/label.txt";

      const app = Catalog.target({
        kind: "app",
        title: "App",
        description: "An application",
        contributions: [
          Catalog.copy(current, "hello.ts", {
            previousContents: Catalog.template(previous),
            conflictOnModify: true,
          }),
          Catalog.copy(previous, "label.txt", {
            existingOnly: true,
            conflictOnModify: false,
            previousContents: "",
          }),
        ],
      });

      const { document, provenance } = yield* build(app);
      const label = yield* templateContents("roots/label.txt");

      assert.deepEqual(document.targets[0]?.contributions, [
        {
          _tag: "file",
          path: "hello.ts",
          contents: yield* templateContents("greeting/templates/hello.ts"),
          previousContents: label,
          conflictOnModify: true,
        },
        {
          _tag: "file",
          path: "label.txt",
          contents: label,
          previousContents: "",
          existingOnly: true,
          conflictOnModify: false,
        },
      ]);
      assert.deepEqual(
        provenance[0]?.templates.map(({ field, template }) => [
          field,
          template,
        ]),
        [
          ["contents", current],
          ["previousContents", previous],
          ["contents", previous],
        ],
      );
    }),
  );

  it.effect(
    "reads shared input once and renders default runtimes in build order",
    Effect.fnUntraced(function* () {
      const calls = yield* Ref.make<ReadonlyArray<string>>([]);

      const record = (call: string) => Ref.update(calls, (xs) => [...xs, call]);

      const app = Catalog.target({
        kind: "app",
        title: "App",
        description: "An application",
        contributions: [
          Catalog.file(
            "RUN.md",
            Effect.fnUntraced(function* (ctx) {
              yield* record("read");

              const label = yield* Catalog.readText("fixtures/roots/label.txt");

              return yield* ctx.config.byRuntime((runtime) =>
                record(runtime).pipe(Effect.as(label + runtime)),
              );
            }),
          ),
        ],
      });

      const { document } = yield* build(app);
      assert.deepEqual(yield* Ref.get(calls), ["read", "bun", "node"]);
      assert.deepEqual(
        document.targets[0]?.contributions.map((e) => [
          e.path,
          Predicate.isTagged(e, "file") && e.contents,
        ]),
        [
          ["{{stack:#if runtime=bun}}RUN.md{{stack:/if}}", "outer\nbun"],
          ["{{stack:#if runtime=node}}RUN.md{{stack:/if}}", "outer\nnode"],
        ],
      );
    }),
  );

  it.effect(
    "retains an existing telemetry guard when a runtime guards the file path",
    Effect.fnUntraced(function* () {
      const app = Catalog.target({
        kind: "app",
        title: "App",
        description: "Metrics",
        contributions: Catalog.when(Catalog.User.runtime.is("bun"), [
          {
            _tag: "file",
            path: "metrics.ts",
            contents: "// metrics",
            when: "telemetryMetrics",
          },
        ]),
      });

      const { document } = yield* build(app);
      assert.deepInclude(document.targets[0]?.contributions[0], {
        path: "{{stack:#if runtime=bun}}metrics.ts{{stack:/if}}",
        when: "telemetryMetrics",
      });
    }),
  );
  it.effect(
    "reports the destination when runtime rendering would nest a v1 path condition",
    Effect.fnUntraced(function* () {
      const destination =
        "{{stack:#if telemetryMetrics}}metrics.ts{{stack:/if}}";

      const app = Catalog.target({
        kind: "app",
        title: "App",
        description: "Metrics",
        contributions: [
          Catalog.file(destination, (ctx) => ctx.config.byRuntime((r) => r)),
        ],
      });

      const { issues } = yield* Effect.flip(build(app));
      assert.deepEqual(issues[0]?.subject, { _tag: "target", kind: "app" });
      assert.equal(issues[0]?.destination, destination);
    }),
  );

  it.effect(
    "guards a package entry on the consumer's package manager",
    Effect.fnUntraced(function* () {
      const npm = Catalog.User.packageManager.is("npm");
      const pkg = Catalog.packageJson("package.json");

      const { document } = yield* build(
        Catalog.target({
          kind: "app",
          title: "App",
          description: "An application",
          contributions: Catalog.when(npm, [
            pkg.script("dev", "npm run start"),
          ]),
        }),
      );

      assert.deepInclude(document.targets[0]?.contributions[0], {
        field: "scripts",
        name: "{{stack:#if packageManager=npm}}dev{{stack:/if}}",
        value: "npm run start",
      });
    }),
  );
  it.effect(
    "guards a template-backed package key without changing its unguarded reuse",
    Effect.fnUntraced(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const directory = yield* fs.makeTempDirectoryScoped({ directory: root });
      const key = path.join(directory, "script-name.txt");
      yield* fs.writeFileString(key, "dev");
      const ref = yield* path.toFileUrl(key);

      const script = {
        _tag: "pkg-json-entry",
        path: "package.json",
        field: "scripts",
        name: templates(ref)("./script-name.txt"),
        value: "bun src/index.ts",
      } as const;

      const { document, provenance } = yield* build(
        Catalog.target({
          kind: "app",
          title: "App",
          description: "Manifest entries",
          contributions: [
            ...Catalog.when(Catalog.User.runtime.is("bun"), [script]),
            script,
          ],
        }),
      );

      const entries = document.targets[0]?.contributions;
      assert.deepEqual(
        entries?.map(
          (edit) => Predicate.isTagged(edit, "pkg-json-entry") && edit.name,
        ),
        ["{{stack:#if runtime=bun}}dev{{stack:/if}}", "dev"],
      );
      assert.deepEqual(
        provenance[0]?.templates.map((t) => t.template),
        [path.relative(root, key), path.relative(root, key)],
      );
    }),
  );

  it.effect(
    "rejects two different whole-edit guards on the same file",
    Effect.fnUntraced(function* () {
      const { metrics, logs } = Catalog.User.telemetry;

      const edits = Catalog.when(metrics, [
        Catalog.file("signals.ts", "export {}"),
      ]);

      const app = Catalog.target({
        kind: "app",
        title: "App",
        description: "Telemetry",
        contributions: Catalog.when(logs, edits),
      });

      const { issues } = yield* Effect.flip(build(app));
      assert.deepInclude(issues[0], {
        subject: { _tag: "target", kind: "app" },
        destination: "signals.ts",
      });
      assert.include(issues[0]?.message, "telemetryMetrics");
      assert.include(issues[0]?.message, "telemetryLogs");
    }),
  );

  it.effect(
    "publishes inline runtime choices in declaration order without splitting the edit",
    Effect.fnUntraced(function* () {
      const pkg = Catalog.packageJson();

      const runner = Catalog.byRuntime({
        deno: "deno task",
        bun: "bun run",
        node: Catalog.User.packageManager,
      });

      const script = Catalog.byRuntime({
        bun: "dev",
        node: "start",
        deno: null,
      });

      const app = Catalog.target({
        kind: "app",
        title: "App",
        description: "Application",
        supportedRuntimes: ["bun", "node", "deno"],
        contributions: [
          pkg.script(script, runner),
          Catalog.file("RUN.md", `Run ${runner.toString()} test`),
        ],
      });

      const { document } = yield* build(app);

      const command =
        "{{stack:#if runtime=deno}}deno task{{stack:/if}}" +
        "{{stack:#if runtime=bun}}bun run{{stack:/if}}" +
        "{{stack:#if runtime=node}}{{stack:packageManager}}{{stack:/if}}";

      assert.deepEqual(document.targets[0]?.contributions, [
        {
          _tag: "pkg-json-entry",
          path: Catalog.targetPath("package.json"),
          field: "scripts",
          name: "{{stack:#if runtime=bun}}dev{{stack:/if}}{{stack:#if runtime=node}}start{{stack:/if}}",
          value: command,
        },
        { _tag: "file", path: "RUN.md", contents: `Run ${command} test` },
      ]);
    }),
  );

  it.effect(
    "reports the owner when a guard would nest a runtime choice in a package key",
    Effect.fnUntraced(function* () {
      const driver = Catalog.byRuntime({
        bun: "bun-driver",
        node: "node-driver",
        deno: null,
      });

      const app = Catalog.target({
        kind: "app",
        title: "App",
        description: "Application",
        contributions: Catalog.when(Catalog.User.runtime.is("bun"), [
          Catalog.packageJson().workspace(driver),
        ]),
      });

      const { issues } = yield* Effect.flip(build(app));
      assert.deepEqual(issues[0]?.subject, { _tag: "target", kind: "app" });
      assert.include(
        issues[0]?.message ?? "",
        "nested or invalid v1 condition",
      );
    }),
  );

  it.effect(
    "defaults to the target manifest and keeps explicit workspace edits in author order",
    Effect.fnUntraced(function* () {
      const pkg = Catalog.packageJson();
      const rootPackage = Catalog.packageJson("package.json");

      const library = Catalog.target({
        kind: "library",
        title: "Library",
        description: "A shared library",
        contributions: [
          pkg.export(".", "./dist/index.js"),
          pkg.script("build", "tsc"),
          pkg.workspace("@repo/domain"),
          pkg.devDependency("typescript", "^6.0.0"),
          rootPackage.workspace("@repo/tools"),
        ],
      });

      const { document } = yield* build(library);

      const entries = document.targets[0]?.contributions.map(
        (edit) =>
          Predicate.isTagged(edit, "pkg-json-entry") && [
            edit.path,
            edit.field,
            edit.name,
            edit.value,
          ],
      );

      const path = "{{stack:targetPath}}/package.json";

      assert.deepEqual(entries, [
        [path, "exports", ".", "./dist/index.js"],
        [path, "scripts", "build", "tsc"],
        [path, "dependencies", "@repo/domain", "{{stack:workspaceDependency}}"],
        [path, "devDependencies", "typescript", "^6.0.0"],
        [
          "package.json",
          "dependencies",
          "@repo/tools",
          "{{stack:workspaceDependency}}",
        ],
      ]);
    }),
  );

  it.effect(
    "publishes Vite's real template and records its source separately from the JSON",
    Effect.fnUntraced(function* () {
      const { document, provenance, json } = yield* Catalog.buildEntry(
        new URL("./fixtures/vite/src/registry.ts", import.meta.url),
      );

      assert.deepEqual(
        document.modules.map((m) => m.id),
        ["config-typescript-vite"],
      );
      assert.deepEqual<ReadonlyArray<string> | undefined>(
        document.targets.find((target) => target.kind === "docs")
          ?.requiredModules,
        ["config-typescript-vite"],
      );
      const edits = document.modules[0]?.contributions;
      assert.deepInclude(edits?.[0], {
        _tag: "file",
        path: "packages/config-typescript/vite.json",
        contents: yield* templateContents("vite/presets/vite.json"),
      });
      assert.deepInclude(edits?.[2], {
        _tag: "pkg-json-entry",
        field: "exports",
        name: "./vite.json",
        value: "./vite.json",
      });

      const source = provenance.find(
        (p) =>
          Predicate.isTagged(p.subject, "module") &&
          p.subject.id === "config-typescript-vite",
      );

      assert.equal(source?.source, "src/Vite.ts");
      assert.equal(source?.templates[0]?.template, "presets/vite.json");

      const published = yield* Schema.decodeEffect(
        Schema.fromJsonString(Schema.Json),
      )(json);

      assert.notProperty(published, "provenance");
    }),
  );

  it.effect(
    "runs only eligible renderers and preserves the order of a guarded group",
    Effect.fnUntraced(function* () {
      const calls = yield* Ref.make<ReadonlyArray<string>>([]);
      const pkg = Catalog.packageJson("package.json");
      const bun = Catalog.User.runtime.is("bun");

      const app = Catalog.target({
        kind: "app",
        title: "App",
        description: "App",
        supportedRuntimes: ["bun", "node"],
        contributions: [
          ...Catalog.when(Catalog.User.runtime.is("deno"), [
            Catalog.copy("missing.ts", "never.ts"),
            Catalog.copyAll("missing"),
          ]),
          ...Catalog.when(bun, [
            Catalog.file("RUN.md", (ctx) =>
              ctx.config.byRuntime((runtime) =>
                Ref.update(calls, (xs) => [...xs, runtime]).pipe(
                  Effect.as("Hello {{stack:projectName}}"),
                ),
              ),
            ),
            pkg.script("dev", "bun src/index.ts"),
          ]),
        ],
      });

      const { document } = yield* build(app);
      assert.deepEqual(yield* Ref.get(calls), ["bun"]);
      const edits = document.targets[0]?.contributions;
      assert.lengthOf(edits ?? [], 2);
      assert.deepInclude(edits?.[0], {
        _tag: "file",
        path: "{{stack:#if runtime=bun}}RUN.md{{stack:/if}}",
        contents: "Hello {{stack:projectName}}",
      });
      assert.deepInclude(edits?.[1], {
        _tag: "pkg-json-entry",
        path: "package.json",
        field: "scripts",
        name: "{{stack:#if runtime=bun}}dev{{stack:/if}}",
        value: "bun src/index.ts",
      });
    }),
  );

  it.effect.each([
    { file: "invalid-utf8.txt", code: "invalid-template" },
    { file: "unknown-token.txt", code: "unsupported-capability" },
  ] as const)(
    "reports the source and destination of an invalid copy of $file",
    Effect.fnUntraced(function* ({ file, code }) {
      const source = "fixtures/invalid/" + file;

      const app = Catalog.target({
        kind: "app",
        title: "App",
        description: "Copies a text template",
        contributions: [Catalog.copy(source, "README.md")],
      });

      const error = yield* Effect.flip(build(app));
      assert.deepInclude(error.issues[0], {
        subject: { _tag: "target", kind: "app" },
        template: source,
        destination: "README.md",
        code,
      });
    }),
  );

  it.effect.each(["copy", "readText"] as const)(
    "%s rejects a symlink to a readable file outside the root",
    Effect.fnUntraced(function* (reader) {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* fs.makeTempDirectoryScoped({ directory: root });
      const link = path.join(dir, "linked.txt");
      yield* fs.symlink(path.resolve(root, "../package.json"), link);
      const source = path.relative(root, link);

      const edit =
        reader === "copy"
          ? Catalog.copy(source, "output.txt")
          : Catalog.file("output.txt", Catalog.readText(source));

      const error = yield* Effect.flip(
        build(
          Catalog.target({
            kind: "app",
            title: "App",
            description: "Link reader",
            contributions: [edit],
          }),
        ),
      );

      assert.equal(error.issues[0]?.destination, "output.txt");
      assert.deepEqual(error.issues[0]?.subject, {
        _tag: "target",
        kind: "app",
      });
      assert.include(error.message.toLowerCase(), "root");
    }),
  );

  it.effect.each(["copy", "readText"] as const)(
    "%s fails when its existing source is outside the catalog root",
    Effect.fnUntraced(function* (reader) {
      const source = "../package.json";

      const edit =
        reader === "copy"
          ? Catalog.copy(source, "output.json")
          : Catalog.file("output.json", Catalog.readText(source));

      const app = Catalog.target({
        kind: "app",
        title: "App",
        description: "App",
        contributions: [edit],
      });

      const error = yield* Effect.flip(build(app));
      assert.equal(error.issues[0]?.destination, "output.json");
      assert.deepEqual(error.issues[0]?.subject, {
        _tag: "target",
        kind: "app",
      });

      if (reader === "copy") assert.include(error.message, "package.json");
    }),
  );

  it.effect(
    "rejects an unsupported token in the Node variant after rendering valid Bun text",
    Effect.fnUntraced(function* () {
      const docs = Catalog.target({
        kind: "docs",
        title: "Docs",
        description: "Documentation",
        supportedRuntimes: ["bun", "node"],
        contributions: [
          Catalog.file("RUN.md", (ctx) =>
            ctx.config.byRuntime((runtime) =>
              runtime === "bun" ? "Run with Bun" : "Run {{stack:unknownToken}}",
            ),
          ),
        ],
      });

      const error = yield* Effect.flip(build(docs));

      const issue = error.issues.find((issue) =>
        issue.message.includes("unknownToken"),
      );

      assert.deepInclude(issue, {
        subject: { _tag: "target", kind: "docs" },
        code: "unsupported-capability",
      });
    }),
  );

  it.effect(
    "reports every independent file and runtime failure with its destination",
    Effect.fnUntraced(function* () {
      const docs = target("docs");
      const renderError = new Error("renderer unavailable");

      const module = Catalog.module("docs-index", {
        title: "Index",
        description: "Index",
        on: [docs],
        supportedRuntimes: ["deno", "bun", "node"],
        contributions: [
          Catalog.file("RUN.md", (ctx) =>
            ctx.config.byRuntime((runtime) => {
              if (runtime === "deno") throw renderError;

              return runtime === "node"
                ? Effect.succeed("node")
                : Effect.fail({ runtime });
            }),
          ),
          Catalog.copy("missing.md", "README.md"),
          Catalog.file("index.ts", () => {
            throw renderError;
          }),
        ],
      });

      const error = yield* Effect.flip(
        build(
          Effect.gen(function* () {
            yield* docs;
            yield* module;
          }),
        ),
      );

      assert.deepEqual(
        error.issues.map((i) => [i.destination, i.runtime]),
        [
          ["RUN.md", "bun"],
          ["RUN.md", "deno"],
          ["README.md", undefined],
          ["index.ts", undefined],
        ],
      );

      for (const issue of error.issues)
        assert.deepEqual(issue.subject, { _tag: "module", id: "docs-index" });
      assert.deepEqual(error.issues[0]?.cause, { runtime: "bun" });
      assert.strictEqual(error.issues[1]?.cause, renderError);
      assert.deepEqual(
        error.issues.map((issue) => issue.code),
        [
          "file-generation-failed",
          "file-generation-failed",
          "missing-template",
          "file-generation-failed",
        ],
      );
      assert.equal(error.issues[2]?.template, "missing.md");
      assert.strictEqual(error.issues[3]?.cause, renderError);
    }),
  );

  it.effect(
    "reports generated and v1 template failures together in owner and edit order",
    Effect.fnUntraced(function* () {
      const docs = target("docs");

      const missing = {
        _tag: "file",
        path: "README.md",
        contents: templates(import.meta.url)("./missing-page.md"),
      } as const;

      const page = (id: string, destination: string) =>
        Catalog.module(id, {
          title: id,
          description: id,
          on: [docs],
          contributions: [
            Catalog.file(destination, Effect.fail("page unavailable")),
            missing,
          ],
        });

      const catalog = Effect.gen(function* () {
        yield* docs;
        yield* Catalog.include({
          targets: [],
          modules: [
            Catalog.defineModules(import.meta.url, [
              {
                id: "legacy",
                title: "Legacy",
                description: "Legacy docs",
                supportedOn: [{ _tag: "kind", kind: "docs" }],
                dependencies: [],
                contributions: [missing],
              },
            ]),
          ],
        });
        yield* page("reference", "api.md");
        yield* page("guide", "tutorial.md");
      });

      const { issues } = yield* Effect.flip(build(catalog));
      assert.deepEqual(
        issues.map(({ subject, destination }) => [subject, destination]),
        [
          [{ _tag: "module", id: "guide" }, "tutorial.md"],
          [{ _tag: "module", id: "guide" }, "README.md"],
          [{ _tag: "module", id: "legacy" }, "README.md"],
          [{ _tag: "module", id: "reference" }, "api.md"],
          [{ _tag: "module", id: "reference" }, "README.md"],
        ],
      );
    }),
  );

  it.effect(
    "shares a namespace import across ordered fields and guarded call arguments",
    Effect.fnUntraced(function* () {
      const path = Catalog.targetPath("src/main.ts");

      const main = Catalog.typescript(path, {
        from: "./metrics",
        namespace: "Metrics",
      });

      const requiredCall = {
        targetVariable: "services",
        functionName: "Layer.mergeAll",
        argumentLists: [["Database"]],
        namedImports: { Database: "./database" },
      } as const;

      const app = Catalog.target({
        kind: "app",
        title: "App",
        description: "Application",
        contributions: [
          main.objectField({
            target: "handlers",
            call: "defineHandlers",
            field: "metrics",
            value: "Metrics.handler",
          }),
          ...Catalog.when(Catalog.User.telemetry.metrics, [
            main.callArgument({
              target: "main",
              call: "pipe",
              argument: "Metrics.report",
              requiredCall,
              afterArgument: "Layer.launch",
              allowFollowingArguments: true,
            }),
          ]),
          Catalog.typescript(path).objectField({
            target: "settings",
            call: "defineSettings",
            field: "port",
            value: "9000",
          }),
        ],
      });

      const { document } = yield* build(app);

      const binding = {
        moduleSpecifier: "./metrics",
        namespaceImport: "Metrics",
      };

      assert.deepEqual(document.targets[0]?.contributions, [
        {
          _tag: "ts-object-field",
          path,
          targetVariable: "handlers",
          functionName: "defineHandlers",
          field: "metrics",
          value: "Metrics.handler",
          import: binding,
        },
        {
          _tag: "ts-call-arg",
          path,
          when: "telemetryMetrics",
          targetVariable: "main",
          functionName: "pipe",
          argument: "Metrics.report",
          requiredCall,
          afterArgument: "Layer.launch",
          allowFollowingArguments: true,
          import: binding,
        },
        {
          _tag: "ts-object-field",
          path,
          targetVariable: "settings",
          functionName: "defineSettings",
          field: "port",
          value: "9000",
        },
      ]);
    }),
  );

  it.effect(
    "inserts named JSX components in slot order and preserves custom markup and imports",
    Effect.fnUntraced(function* () {
      const path = Catalog.targetPath("src/app.tsx");

      const app = Catalog.target({
        kind: "app",
        title: "App",
        description: "Application",
        contributions: [
          Catalog.jsxSlot(path, {
            slot: "cards",
            from: "./Clock",
            name: "Clock",
          }),
          Catalog.jsxSlot(path, {
            slot: "cards",
            from: "./Status",
            name: "Status",
            content: "<Status compact />",
          }),
          Catalog.jsxSlot(path, {
            slot: "cards",
            import: { from: "./Guide", default: "Guide" },
            content: "<Guide>Start here</Guide>",
          }),
          Catalog.jsxSlot(path, { slot: "cards", content: "<hr />" }),
        ],
      });

      const { document } = yield* build(app);
      const slot = { _tag: "jsx-slot", path, slotId: "cards" } as const;

      assert.deepEqual(document.targets[0]?.contributions, [
        {
          ...slot,
          content: "<Clock />",
          import: { moduleSpecifier: "./Clock", namedImports: ["Clock"] },
        },
        {
          ...slot,
          content: "<Status compact />",
          import: { moduleSpecifier: "./Status", namedImports: ["Status"] },
        },
        {
          ...slot,
          content: "<Guide>Start here</Guide>",
          import: { moduleSpecifier: "./Guide", defaultImport: "Guide" },
        },
        { ...slot, content: "<hr />" },
      ]);
    }),
  );

  it.effect(
    "keeps a seed file and its TypeScript import together under the metrics setting",
    Effect.fnUntraced(function* () {
      const docs = target("docs");
      const path = Catalog.targetPath("src/index.ts");
      const layer = { into: "All", from: "./Metrics", name: "Metrics" };

      const source = {
        _tag: "file",
        path: "README.md",
        contents: "Metrics for {{stack:projectName}}.",
      } as const;

      const files = [
        source,
        Catalog.copy("fixtures/greeting/templates/hello.ts", "seed.ts", {
          createOnly: true,
        }),
        pipe(path, Catalog.mergeLayer(layer)),
      ];

      const module = Catalog.module("metrics", {
        title: "Metrics",
        description: "Metrics",
        on: [docs],
        contributions: pipe(
          files,
          Catalog.when(Catalog.User.telemetry.metrics),
        ),
      });

      const { document } = yield* build(
        Effect.gen(function* () {
          yield* docs;
          yield* module;
        }),
      );

      const edits = document.modules[0]?.contributions;
      assert.deepInclude(edits?.[0], { ...source, when: "telemetryMetrics" });
      assert.deepInclude(edits?.[1], {
        _tag: "file",
        createOnly: true,
        when: "telemetryMetrics",
        contents: yield* templateContents("greeting/templates/hello.ts"),
      });
      assert.deepInclude(edits?.[2], {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        when: "telemetryMetrics",
        targetVariable: "All",
        functionName: "Layer.mergeAll",
        argument: "Metrics",
        import: { moduleSpecifier: "./Metrics", namedImports: ["Metrics"] },
      });
    }),
  );

  it.effect(
    "rejects a runtime-guarded import that v1 cannot represent",
    Effect.fnUntraced(function* () {
      const unsupported = Catalog.mergeLayer("src/index.ts", {
        into: "Live",
        from: "./Metrics",
        name: "MetricsLive",
      });

      const app = Catalog.target({
        kind: "app",
        title: "App",
        description: "App",
        contributions: Catalog.when(Catalog.User.runtime.is("bun"), [
          Catalog.file("metrics.ts", "export {}"),
          unsupported,
        ]),
      });

      const error = yield* Effect.flip(build(app));
      assert.include(error.message, "app");
      assert.include(error.message, "src/index.ts");
      assert.include(error.message, "bun");
    }),
  );
});

describe("templates", () => {
  it("should resolve template paths with URL semantics when the base has or lacks a trailing slash", () => {
    const base = new URL("file:///catalog/templates/");
    assert.strictEqual(
      templates(base)("./app/main.ts").url,
      "file:///catalog/templates/app/main.ts",
    );
    // Without a trailing slash the base names a file, as in module resolution.
    assert.strictEqual(
      templates(new URL("file:///catalog/templates"))("./app/main.ts").url,
      "file:///catalog/app/main.ts",
    );
  });
});
