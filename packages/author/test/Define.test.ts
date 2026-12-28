import { NodeServices } from "@effect/platform-node";
import { assert, layer, vi } from "@effect/vitest";
import * as Catalog from "@stack-effect/author";
import { Effect, Ref, Schema } from "effect";
import { build, root, target } from "./fixtures/catalog";

layer(NodeServices.layer)("catalog registration", (it) => {
  const kinds = ["app", "docs", "server"] as const;

  const registrations = Schema.Array(Schema.Literals(kinds)).check(
    Schema.isMaxLength(12),
  );

  it.effect.prop(
    "publishes exactly the yielded targets, once each in kind order",
    [registrations],
    Effect.fnUntraced(function* ([yields]) {
      const targets = {
        app: target("app"),
        docs: target("docs"),
        server: target("server"),
      };

      const { document } = yield* build(
        Effect.forEach(yields, (kind) => targets[kind], { discard: true }),
      );

      assert.deepEqual<ReadonlyArray<string>>(
        document.targets.map((t) => t.kind),
        kinds.filter((kind) => yields.includes(kind)),
      );
    }),
  );

  it.effect(
    "locates swapped target and module references from JavaScript catalogs",
    Effect.fnUntraced(function* () {
      const app = target("app");
      const fields = { title: "Guide", description: "Guide" };
      const guide = Catalog.module("guide", { ...fields, on: [app] });

      const reader = Catalog.module("reader", {
        ...fields,
        // @ts-expect-error JavaScript callers can supply a module where a target belongs.
        on: [guide],
        // @ts-expect-error JavaScript callers can supply a target where a module belongs.
        dependencies: [Catalog.requiresModule(app)],
      });

      const error = yield* Effect.flip(build(Effect.all([app, guide, reader])));
      assert.lengthOf(error.issues, 2);

      for (const issue of error.issues) {
        assert.equal(issue.code, "missing-reference");
        assert.deepEqual(issue.subject, { _tag: "module", id: "reader" });
        assert.match(issue.sources[0] ?? "", /^Define\.test\.ts:\d+:\d+$/);
      }
    }),
  );

  it.effect(
    "publishes a reusable module at its call site with the same edits as the two-argument form",
    Effect.fnUntraced(function* () {
      const app = Catalog.target({
        kind: "app",
        title: "App",
        description: "Application",
        supportedRuntimes: Catalog.allRuntimes,
      });

      const definition = {
        id: "guide",
        options: {
          title: "Guide",
          description: "Run the application",
          on: [app],
          supportedRuntimes: Catalog.bunAndNode,
          contributions: [Catalog.file("RUN.md", Catalog.User.runtime)],
        },
        dependency: "factory metadata",
      } as const;

      const guide = Catalog.module(definition);
      const direct = Catalog.module(definition.id, definition.options);
      const result = yield* build(Effect.all([app, guide, guide]));
      const expected = yield* build(Effect.all([app, direct]));

      assert.equal(result.json, expected.json);
      assert.deepEqual(result.provenance, expected.provenance);
      assert.deepInclude(result.provenance, {
        subject: { _tag: "module", id: "guide" },
        source: "Define.test.ts",
        templates: [],
      });
      assert.deepEqual(result.document.targets[0]?.supportedRuntimes, [
        "bun",
        "node",
        "deno",
      ]);
      assert.deepEqual(result.document.modules[0]?.supportedRuntimes, [
        "bun",
        "node",
      ]);
    }),
  );

  it.effect(
    "publishes a module whose stack frame has a line but no column",
    Effect.fnUntraced(function* () {
      const app = target("app");

      using capture = vi
        .spyOn(Error, "captureStackTrace")
        .mockImplementationOnce((error) => {
          Object.assign(error, {
            stack: `Error\n    at ${import.meta.filename}:81`,
          });
        });

      const guide = Catalog.module("guide", {
        title: "Guide",
        description: "Run the application",
        on: [app],
      });

      assert.lengthOf(capture.mock.calls, 1);
      capture.mockRestore();
      const { provenance } = yield* build(Effect.all([app, guide]));

      assert.deepInclude(provenance, {
        subject: { _tag: "module", id: "guide" },
        source: "Define.test.ts",
        templates: [],
      });
    }),
  );

  it.effect(
    "keeps the first registration of each declaration and included group in declaration order",
    Effect.fnUntraced(function* () {
      const server = target("server");

      const app = Catalog.target({
        kind: "app",
        title: "App",
        description: "Application",
        requiredModules: [],
      });

      const feature = {
        title: "API",
        description: "Serve requests",
        on: [server],
      } as const;

      const rest = Catalog.module("rest", feature);
      const admin = Catalog.module("admin", feature);

      const rpc = Catalog.defineModules(import.meta.url, [
        {
          id: "rpc",
          title: "RPC",
          description: "Remote calls",
          supportedOn: [{ _tag: "kind", kind: "server" }],
          dependencies: [],
          contributions: [],
        },
      ]);

      const { document } = yield* build(
        Effect.gen(function* () {
          yield* server;
          yield* rest;
          yield* Catalog.include({ targets: [], modules: [rpc] });
          yield* app;
          yield* admin;
          yield* rest;
          yield* Catalog.include({ targets: [], modules: [rpc] });
        }),
        { order: "declaration" },
      );

      assert.deepEqual(
        document.targets.map((t) => t.kind),
        ["server", "app"],
      );
      assert.notProperty(document.targets[0], "requiredModules");
      assert.deepEqual(document.targets[1]?.requiredModules, []);
      assert.deepEqual(
        document.modules.map((m) => m.id),
        ["rest", "rpc", "admin"],
      );
    }),
  );

  it.effect(
    "locates duplicate declarations before rendering or loading a linked catalog",
    Effect.fnUntraced(function* () {
      const fields = {
        kind: "app",
        title: "App",
        description: "Application",
        contributions: [
          Catalog.file(
            "RUN.md",
            Effect.die("duplicate declarations must fail before rendering"),
          ),
        ],
      };

      const entry = build(
        Effect.gen(function* () {
          yield* Catalog.target(fields);
          yield* Catalog.target(fields);
        }),
        {
          requires: ["official"],
          official: Effect.die(
            "duplicate declarations must fail before loading Official",
          ),
        },
      );

      const { issues } = yield* Effect.flip(entry);
      const [duplicate] = issues;
      assert.equal(duplicate?.code, "duplicate-id");
      assert.equal(new Set(duplicate?.sources).size, 2);

      for (const site of duplicate?.sources ?? [])
        assert.match(site, /^Define\.test\.ts:\d+:\d+$/);
    }),
  );

  it.effect(
    "publishes each yielded object once and keeps JSON stable across yield orders",
    Effect.fnUntraced(function* () {
      const react = target("client-react");
      const docs = target("docs");

      const vite = Catalog.module("vite", {
        title: "Vite",
        description: "Vite preset",
        on: [react, docs],
        contributions: [
          Catalog.file("z.txt", "first"),
          Catalog.file("a.txt", "second"),
        ],
      });

      const base = Catalog.module("base", {
        title: "Base",
        description: "Base",
        on: [react],
      });

      const first = yield* build(
        Effect.gen(function* () {
          yield* vite;
          yield* docs;
          yield* base;
          yield* react;
          yield* vite;
        }),
      );

      const second = yield* build(
        Effect.gen(function* () {
          yield* react;
          yield* base;
          yield* docs;
          yield* vite;
        }),
      );

      assert.equal(first.json, second.json);
      assert.deepEqual(
        first.document.modules.map((m) => m.id),
        ["base", "vite"],
      );
      assert.deepEqual(
        first.document.modules[1]?.contributions.map((c) => c.path),
        ["z.txt", "a.txt"],
      );

      const docsOnly = yield* build(docs);
      assert.isEmpty(docsOnly.document.modules);
    }),
  );

  it.effect(
    "re-running an entry collects only declarations yielded on that run",
    Effect.fnUntraced(function* () {
      const select = yield* Ref.make("app");
      const app = target("app");
      const docs = target("docs");

      const entry = build(
        Effect.gen(function* () {
          const kind = yield* Ref.get(select);
          yield* kind === "app" ? app : docs;
        }),
      );

      const first = yield* entry;
      yield* Ref.set(select, "docs");
      const second = yield* entry;
      assert.deepEqual(
        first.document.targets.map((t) => t.kind),
        ["app"],
      );
      assert.deepEqual(
        second.document.targets.map((t) => t.kind),
        ["docs"],
      );
    }),
  );

  it.effect(
    "publishes a legacy example alongside Greeting with its original template provenance",
    Effect.fnUntraced(function* () {
      const { document, provenance } = yield* Catalog.buildEntry(
        new URL("./fixtures/greeting/migration.ts", import.meta.url),
      );

      assert.deepEqual(
        document.modules.map((m) => m.id),
        ["app-examples", "app-greeting"],
      );
      const [examples] = document.modules;
      const destination = "{{stack:targetPath}}/examples/hello.ts";
      assert.deepEqual<Catalog.ModuleInput["dependencies"] | undefined>(
        examples?.dependencies,
        [{ _tag: "required-module", target: "self", moduleId: "app-greeting" }],
      );
      assert.deepEqual(examples?.contributions, [
        {
          _tag: "file",
          path: destination,
          contents: 'console.log("Hello from {{stack:projectName}}!");\n',
        },
      ]);
      assert.deepInclude(provenance, {
        subject: { _tag: "module", id: "app-examples" },
        source: "migration.ts",
        templates: [
          {
            contribution: 0,
            field: "contents",
            contributionPath: destination,
            template: "templates/hello.ts",
          },
        ],
      });
    }),
  );

  it.effect(
    "includes a legacy module and requires an explicit opt-in to publish its Finalize script",
    Effect.fnUntraced(function* () {
      const scripts = [
        { label: "Build", command: "bun run build", phase: "finalize" },
      ] as const;

      const group = Catalog.defineModules(import.meta.url, [
        {
          id: "legacy",
          title: "Legacy",
          description: "Legacy",
          supportedOn: [{ _tag: "kind", kind: "app" }],
          dependencies: [],
          contributions: [],
          scripts,
        },
      ]);

      const apps = Catalog.defineTargets(import.meta.url, [
        {
          kind: "app",
          title: "App",
          description: "A legacy app",
          contributions: [],
          requiredModules: ["legacy"],
        },
      ]);

      const declarations = Effect.gen(function* () {
        yield* Catalog.module("runner", {
          title: "Runner",
          description: "Run the legacy build",
          on: ["app"],
          dependencies: [Catalog.requiresModule("legacy")],
        });
        yield* Catalog.include({ targets: [apps], modules: [group] });
      });

      const rejected = yield* Effect.flip(build(declarations));
      assert.include(rejected.message, "legacy");
      assert.include(rejected.message.toLowerCase(), "finalize");

      const { document } = yield* build(declarations, {
        finalizeScripts: "allow",
      });

      assert.deepEqual(
        document.modules.map((m) => m.id),
        ["legacy", "runner"],
      );
      assert.deepEqual<ReadonlyArray<string> | undefined>(
        document.targets[0]?.requiredModules,
        ["legacy"],
      );
      assert.deepEqual(document.modules[0]?.scripts, scripts);
    }),
  );

  it.effect(
    "requires the exact referenced React declaration even when its kind was published",
    Effect.fnUntraced(function* () {
      const { React, Docs, Foldkit } = yield* Effect.promise(
        () => import("./fixtures/vite/src/targets"),
      );

      const { Vite } = yield* Effect.promise(
        () => import("./fixtures/vite/src/Vite"),
      );

      const preview = Catalog.target({
        kind: React.kind,
        title: "Preview",
        description: "Preview client",
      });

      const error = yield* Effect.flip(
        build(
          Effect.gen(function* () {
            yield* preview;
            yield* Docs;
            yield* Foldkit;
            yield* Vite;
          }),
        ),
      );

      assert.include(error.message, "vite");
      assert.include(error.message, "client-react");
      assert.include(error.message, "src/Vite.ts");
      assert.include(error.message, "Define.test.ts");

      const byKind = Catalog.module("vite", {
        title: "Vite",
        description: "Vite preset",
        on: ["client-react"],
      });

      const { document } = yield* build(
        Effect.gen(function* () {
          yield* preview;
          yield* byKind;
        }),
      );

      assert.deepEqual(
        document.modules.map((m) => m.id),
        ["vite"],
      );
    }),
  );

  it.effect(
    "reports both declarations before loading Official or rendering a file",
    Effect.fnUntraced(function* () {
      const started = yield* Ref.make(0);
      const touched = Ref.update(started, (n) => n + 1);

      const old = Catalog.defineModules(
        new URL("./fixtures/vite/src/registry.ts", import.meta.url),
        [
          {
            id: "vite",
            title: "Old Vite",
            description: "Legacy preset",
            supportedOn: [{ _tag: "kind", kind: "docs" }],
            dependencies: [],
            contributions: [],
          },
        ],
      );

      const official = touched.pipe(
        Effect.andThen(
          Catalog.define("stack-effect-official", {}, target("server")),
        ),
        Effect.map(({ document }) => document),
      );

      const vite = Catalog.module("vite", {
        title: "Vite",
        description: "New preset",
        on: ["docs"],
        contributions: [
          Catalog.file("vite.txt", touched.pipe(Effect.as("vite"))),
          Catalog.copy("missing.json", "vite.json"),
        ],
      });

      const error = yield* Effect.flip(
        build(
          Effect.gen(function* () {
            yield* target("docs");
            yield* Catalog.include({ targets: [], modules: [old] });
            yield* vite;
          }),
          { requires: ["official"], official },
        ),
      );

      assert.equal(yield* Ref.get(started), 0);
      assert.lengthOf(error.issues, 1);
      const [issue] = error.issues;
      assert.equal(issue?.code, "duplicate-id");
      assert.deepEqual(issue?.subject, { _tag: "module", id: "vite" });
      assert.include(issue?.sources.join(" "), "vite/src/registry.ts");
      assert.include(issue?.sources.join(" "), "Define.test.ts");
    }),
  );
});

layer(NodeServices.layer)("dependencies and project choices", (it) => {
  it.effect(
    "checks module dependencies before rendering and resolves a published module by declaration or ID",
    Effect.fnUntraced(function* () {
      const renders = yield* Ref.make(0);

      const app = Catalog.target({
        kind: "app",
        title: "App",
        description: "Application",
        contributions: [
          Catalog.file(
            "README.md",
            Ref.update(renders, (n) => n + 1).pipe(Effect.as("Hello")),
          ),
        ],
      });

      const base = Catalog.module("base", {
        title: "Base",
        description: "Base",
        on: [app],
      });

      const feature = (dependency: Catalog.ModuleSelector) =>
        Catalog.module("feature", {
          title: "Feature",
          description: "Feature",
          on: [app],
          dependencies: [Catalog.requiresModule(dependency)],
        });

      const entry = (selector: Catalog.ModuleSelector) =>
        build(
          Effect.gen(function* () {
            yield* app;
            yield* feature(selector);
            yield* base;
          }),
        );

      const missing = yield* Effect.flip(entry("missing"));
      assert.include(missing.message, "feature");
      assert.include(missing.message, "missing");
      assert.equal(yield* Ref.get(renders), 0);

      const server = target("server");

      const serverOnly = Catalog.module("server-db", {
        title: "Database",
        description: "Database for servers",
        on: [server],
      });

      const incompatible = yield* Effect.flip(
        build(
          Effect.gen(function* () {
            yield* app;
            yield* server;
            yield* serverOnly;
            yield* feature(serverOnly);
          }),
        ),
      );

      assert.equal(incompatible.issues[0]?.code, "unsupported-target");
      assert.equal(yield* Ref.get(renders), 0);

      const direct = yield* entry(base);
      const byId = yield* entry("base");
      assert.equal(yield* Ref.get(renders), 2);
      assert.equal(byId.json, direct.json);

      const dependency = direct.document.modules.find((m) => m.id === "feature")
        ?.dependencies[0];

      assert.deepInclude(dependency, {
        _tag: "required-module",
        target: "self",
      });
      assert.equal(
        dependency?._tag === "required-module" && String(dependency.moduleId),
        "base",
      );
    }),
  );

  it.effect(
    "rejects a reference to an unpublished module even when its ID was published",
    Effect.fnUntraced(function* () {
      const { App } = yield* Effect.promise(
        () => import("./fixtures/greeting/src/targets"),
      );

      const { Greeting } = yield* Effect.promise(
        () => import("./fixtures/greeting/src/greeting"),
      );

      const other = Catalog.module("app-greeting", {
        title: "Another greeting",
        description: "Print a greeting",
        on: [App],
      });

      const catalog = Effect.gen(function* () {
        yield* App;
        yield* Greeting;
        yield* Catalog.module("app-welcome", {
          title: "Welcome",
          description: "Welcome the user",
          on: [App],
          dependencies: [Catalog.requiresModule(other)],
        });
      });

      const error = yield* Effect.flip(build(catalog));

      for (const detail of [
        "app-welcome",
        "app-greeting",
        "greeting.ts",
        "Define.test.ts",
      ])
        assert.include(error.message, detail);
    }),
  );

  it.effect.each(["dependencies", "devDependencies"] as const)(
    "uses the bound package for %s and an interpolated file",
    Effect.fnUntraced(function* (field) {
      const server = target("server");

      const client = Catalog.target({
        kind: "client",
        title: "Client",
        description: "Client",
        contributions: [
          {
            _tag: "file",
            path: "README.md",
            contents: "{{stack:dependencyPackage=reader/backend}}",
          },
        ],
      });

      const backend = Catalog.requiresTarget(server.named("api"), {
        role: "backend",
      });

      const pkg = Catalog.packageJson();

      const module = Catalog.module("reader", {
        title: "Reader",
        description: "Reader",
        on: [client.named("shop")],
        dependencies: [backend],
        contributions: [
          field === "dependencies"
            ? pkg.workspace(backend.packageName)
            : pkg.devDependency(
                backend.packageName,
                Catalog.workspaceDependency,
              ),
          Catalog.file(
            Catalog.targetPath("backend.txt"),
            `Connect to ${backend.packageName.toString()}.`,
          ),
        ],
      });

      const { document } = yield* build(
        Effect.gen(function* () {
          yield* client;
          yield* server;
          yield* module;
        }),
      );

      const readme = document.targets.find((t) => t.kind === "client")
        ?.contributions[0];

      assert.deepInclude(readme, {
        contents: "{{stack:dependencyPackage=reader/backend}}",
      });
      const reader = document.modules[0];
      const selector = reader?.supportedOn[0];
      assert.equal(selector?._tag, "identity");
      assert.equal(
        selector?._tag === "identity" && String(selector.identity.toKey()),
        "client/shop",
      );
      const dependency = reader?.dependencies[0];
      assert.equal(dependency?._tag, "required-target");
      assert.equal(
        dependency?._tag === "required-target" &&
          String(dependency.identity.toKey()),
        "server/api",
      );
      assert.equal(dependency?.role, "backend");
      assert.deepInclude(reader?.contributions[0], {
        _tag: "pkg-json-entry",
        field,
        path: "{{stack:targetPath}}/package.json",
        name: "{{stack:dependencyPackage=reader/backend}}",
        value: "{{stack:workspaceDependency}}",
      });
      assert.deepInclude(reader?.contributions[1], {
        contents: "Connect to {{stack:dependencyPackage=reader/backend}}.",
      });
    }),
  );

  it.effect.each([
    "omits the role",
    "declares another role with the same name",
  ] as const)(
    "reports the consumer of a shared edit when it %s",
    Effect.fnUntraced(function* (selection) {
      const server = target("server");

      const backend = Catalog.requiresTarget(server.named("api"), {
        role: "backend",
      });

      const shared = Catalog.file(
        "backend.txt",
        // oxlint-disable-next-line typescript/restrict-template-expressions -- Ordinary interpolation is part of the public contract.
        `Connect to ${backend.packageName}.`,
      );

      const app = target("app");

      const fields = {
        title: "Reader",
        description: "Reader",
        on: [app] as const,
        contributions: [shared],
      };

      const owner = Catalog.module("owner", {
        ...fields,
        dependencies: [backend],
      });

      const consumer = Catalog.module("reader", {
        ...fields,
        dependencies:
          selection === "omits the role"
            ? []
            : [
                Catalog.requiresTarget(server.named("billing"), {
                  role: "backend",
                }),
              ],
      });

      const error = yield* Effect.flip(
        build(
          Effect.gen(function* () {
            yield* app;
            yield* server;
            yield* owner;
            yield* consumer;
          }),
        ),
      );

      assert.lengthOf(error.issues, 1);
      assert.deepEqual(error.issues[0]?.subject, {
        _tag: "module",
        id: "reader",
      });
      assert.equal(error.issues[0]?.destination, "backend.txt");
      assert.equal(error.issues[0]?.code, "missing-reference");
      assert.include(error.message, "backend");
    }),
  );

  it.effect.each([
    ["Reader", "backend"],
    ["reader", "back/end"],
  ] as const)(
    "locates an unencodable package reference for %s and role %s",
    Effect.fnUntraced(function* ([id, role]) {
      const server = target("server");
      const backend = Catalog.requiresTarget(server.named("api"), { role });

      const reader = Catalog.module(id, {
        title: "Reader",
        description: "Read from the backend",
        on: [server],
        dependencies: [backend],
        contributions: [Catalog.file("backend.txt", backend.packageName)],
      });

      const error = yield* Effect.flip(
        build(
          Effect.gen(function* () {
            yield* server;
            yield* reader;
          }),
        ),
      );

      assert.deepInclude(error.issues[0], {
        code: "unsupported-capability",
        subject: { _tag: "module", id },
        destination: "backend.txt",
      });
      assert.include(error.message, role);
    }),
  );

  it.effect(
    "encodes one repetition per connection and rejects a second role inside it",
    Effect.fnUntraced(function* () {
      const server = target("server");
      const app = target("app");

      const connect = Catalog.module("connect", {
        title: "Connect",
        description: "Connect",
        on: [app],
        dependencies: [
          Catalog.requiresModule("index", { on: server.named("api") }),
        ],
      });

      const incoming = { cardinality: "many", fromModule: connect } as const;

      const clients = Catalog.requiresTarget(app.named(""), {
        ...incoming,
        role: "clients",
      });

      const peers = Catalog.requiresTarget(app.named(""), {
        ...incoming,
        role: "peers",
      });

      const path = Catalog.targetPath("links.txt");

      const entry = (contributions: ReadonlyArray<Catalog.Edit>) =>
        build(
          Effect.gen(function* () {
            yield* app;
            yield* server;
            yield* connect;
            yield* Catalog.module("index", {
              title: "Index",
              description: "Index",
              on: [server],
              dependencies: [clients, peers],
              contributions,
            });
          }),
        );

      const single = Catalog.forEach(clients, (c) => [
        Catalog.file(
          Catalog.targetPath(`clients/${c.identifier.toString()}.txt`),
          c.packageName,
        ),
      ]);

      const adjacent = Catalog.forEach(peers, (p) => [
        Catalog.file(path, p.packageName),
        Catalog.copyAll("fixtures/greeting/templates"),
      ]);

      const { document } = yield* entry([
        ...single,
        ...Catalog.when(Catalog.User.telemetry.metrics, adjacent),
      ]);

      const edits = document.modules.find(
        (m) => m.id === "index",
      )?.contributions;

      assert.deepEqual(
        edits?.map((edit) => edit.forEach),
        ["clients", "peers", "peers", "peers"],
      );
      assert.equal(edits?.[1]?.when, "telemetryMetrics");
      assert.deepEqual(
        edits?.slice(2).map((edit) => edit.when),
        ["telemetryMetrics", "telemetryMetrics"],
      );
      assert.deepInclude(edits?.[0], {
        _tag: "file",
        forEach: "clients",
        path: "{{stack:targetPath}}/clients/{{stack:connectionIdentifier}}.txt",
        contents: "{{stack:dependencyPackage=index/clients}}",
      });

      const unlisted = Catalog.requiresTarget(app.named(""), {
        ...incoming,
        role: "clients",
      });

      const missing = yield* Effect.flip(
        entry(
          Catalog.forEach(unlisted, () => [Catalog.file(path, "plain text")]),
        ),
      );

      assert.equal(missing.issues[0]?.code, "missing-reference");
      assert.include(missing.message, "clients");

      const nested = Catalog.forEach(clients, () =>
        Catalog.forEach(peers, (p) => [Catalog.file(path, p.packageName)]),
      );

      const error = yield* Effect.flip(entry(nested));
      assert.include(error.message, "clients");
      assert.include(error.message, "peers");
      assert.include(error.message, "links.txt");

      const raw = Catalog.forEach(clients, () => [
        {
          _tag: "file",
          path,
          contents: "peer",
          forEach: "peers",
        },
      ]);

      const mixed = yield* Effect.flip(entry(raw));
      assert.deepEqual(mixed.issues[0]?.subject, {
        _tag: "module",
        id: "index",
      });

      for (const part of ["clients", "peers", "links.txt"])
        assert.include(mixed.message, part);
    }),
  );

  it.effect(
    "derives the workspace category and reports competing or unsupported runtime defaults",
    Effect.fnUntraced(function* () {
      const workspace = target("workspace");

      const renders = yield* Ref.make(0);

      const choice = (
        id: string,
        defaultFor: ReadonlyArray<Catalog.RuntimeName>,
      ) =>
        Catalog.module(id, {
          title: id,
          description: id,
          on: [workspace],
          categories: ["lint", "quality"],
          supportedRuntimes: ["bun"],
          configures: { setting: "lint", value: id, defaultFor },
          contributions: [
            Catalog.file(
              "tools.txt",
              Ref.update(renders, (n) => n + 1).pipe(Effect.as(id)),
            ),
          ],
        });

      const tool = choice("oxlint", ["bun"]);

      const { document } = yield* build(
        Effect.gen(function* () {
          yield* workspace;
          yield* tool;
          yield* choice("biome", []);
        }),
      );

      const option = document.modules.find((m) => m.id === "oxlint");
      assert.deepEqual(option?.categories?.map(String), ["lint", "quality"]);
      assert.equal(option?.configurationValue, "oxlint");
      assert.deepEqual(option?.configurationDefaults, ["bun"]);
      const successfulRenders = yield* Ref.get(renders);

      const conflict = yield* Effect.flip(
        build(
          Effect.gen(function* () {
            yield* workspace;
            yield* tool;
            yield* choice("biome", ["bun"]);
          }),
        ),
      );

      for (const name of ["oxlint", "biome", "lint", "bun"])
        assert.include(conflict.message, name);
      assert.equal(yield* Ref.get(renders), successfulRenders);

      const unsupported = yield* Effect.flip(
        build(
          Effect.gen(function* () {
            yield* workspace;
            yield* choice("biome", ["deno"]);
          }),
        ),
      );

      assert.include(unsupported.message, "biome");
      assert.include(unsupported.message, "deno");
    }),
  );
  it.effect(
    "allows lint and format defaults to share an extra category and tool value",
    Effect.fnUntraced(function* () {
      const workspace = target("workspace");

      const { document } = yield* build(
        Effect.gen(function* () {
          yield* workspace;

          for (const setting of ["lint", "format"] as const)
            yield* Catalog.module(`biome-${setting}`, {
              title: "Biome",
              description: "Check the workspace",
              on: [workspace],
              categories: ["quality"],
              configures: { setting, value: "biome", defaultFor: ["bun"] },
            });
        }),
      );

      assert.deepEqual(
        document.modules.map(({ id }) => String(id)),
        ["biome-format", "biome-lint"],
      );
    }),
  );

  it.effect(
    "rejects a workspace tool that would also appear under another setting",
    Effect.fnUntraced(function* () {
      const workspace = target("workspace");

      const error = yield* Effect.flip(
        build(
          Effect.gen(function* () {
            yield* workspace;
            yield* Catalog.module("biome-lint", {
              title: "Biome",
              description: "Lint the workspace",
              on: [workspace],
              configures: { setting: "lint", value: "biome" },
              categories: ["format"],
            });
          }),
        ),
      );

      for (const part of ["biome-lint", "lint", "format"])
        assert.include(error.message, part);
    }),
  );

  it.effect(
    "lets Labs offer a lint choice alongside Official's Bun default and rejects a second default",
    Effect.fnUntraced(function* () {
      const workspace = target("workspace");

      const { document: official } = yield* Catalog.define(
        "stack-effect-official",
        {},
        Effect.gen(function* () {
          yield* workspace;
          yield* Catalog.module("official-default", {
            title: "Oxlint",
            description: "Official lint",
            on: [workspace],
            configures: {
              setting: "lint",
              value: "oxlint",
              defaultFor: ["bun"],
            },
          });
        }),
      ).pipe(Effect.provideService(Catalog.BuildRoot, root));

      const labs = (
        configures: Catalog.ToolChoice,
        categories: ReadonlyArray<string>,
      ) =>
        build(
          Catalog.module("labs-option", {
            title: "Biome",
            description: "Labs lint",
            on: [Catalog.external("official").target("workspace")],
            categories,
            configures,
          }),
          { official },
        );

      const setting = { setting: "lint", value: "biome" } as const;
      const { document } = yield* labs(setting, ["quality"]);
      assert.sameMembers(document.modules[0]?.categories?.map(String) ?? [], [
        "lint",
        "quality",
      ]);
      assert.isEmpty(document.modules[0]?.configurationDefaults ?? []);

      const conflict = yield* Effect.flip(
        labs({ ...setting, defaultFor: ["bun"] }, []),
      );

      for (const part of ["labs-option", "official-default", "lint", "bun"])
        assert.include(conflict.message, part);
    }),
  );
});
