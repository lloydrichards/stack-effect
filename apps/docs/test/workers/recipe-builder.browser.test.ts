import { afterEach, assert, beforeEach, it } from "@effect/vitest";
import { Blueprint } from "@repo/domain/Blueprint";
import {
  TargetIdentity,
  TargetKey,
  TargetKind,
  CatalogSources,
  defaultCatalogSources,
  // oxlint-disable-next-line import/no-duplicates -- The cleanup batch combines these imports.
} from "@repo/domain/Catalog";
import { ModuleId } from "@repo/domain/Catalog";
import { RecipePreview, RecipePreviewInput } from "@repo/domain/Recipe";
import { STACK_CONFIG_SCHEMA_URL, StackConfig } from "@repo/domain/StackConfig";
import { Cause, Effect, Exit, Option, Schema } from "effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import { AtomRegistry } from "effect/reactivity";
import {
  type CatalogAtomRequest,
  catalogAtom,
  previewAtom,
} from "../../app/atom/recipe-builder-atom";
import { toRecipePreviewInput } from "../../app/components/recipe-builder/form";
import {
  decodeRecipeBuilderUrl,
  encodeRecipeBuilderUrl,
} from "../../app/components/recipe-builder/recipe-builder-url";
import { RecipeBuilderRpcError } from "../../app/workers/recipe-builder/domain";
import { fullStackRecipeFixture } from "../components/recipe-builder/recipe-fixtures";
import { registryParityCases } from "../fixtures/registry-parity";

/** The request the preview atom receives. */
type PreviewAtomRequest = {
  readonly sessionId: number;
  readonly targetIdentityKey: string;
  readonly input: RecipePreviewInput;
};

const CliParityResult = Schema.Struct({
  // The parity fixture resolves this in-process; only the files come from the CLI.
  expectedBlueprint: Blueprint,
  files: RecipePreview.fields.files,
});

const catalogSource = () =>
  new URL("/registry/v1/catalog.json", window.location.origin).toString();

const customSource = (name: string) => ({
  name,
  url: new URL(
    `/registry-test/custom/${name}.json`,
    window.location.origin,
  ).toString(),
});

const sourcesOf = (...entries: ReadonlyArray<unknown>) =>
  Schema.decodeUnknownSync(CatalogSources)(entries);

const official = { name: "official" };

const rpcFailure = <A, E>(exit: Exit.Exit<A, E>) =>
  Exit.isFailure(exit)
    ? Cause.findErrorOption(exit.cause).pipe(
        Option.filter(Schema.is(RecipeBuilderRpcError)),
        Option.getOrUndefined,
      )
    : undefined;

const customOnlyInput = (
  name: string,
  catalogs: CatalogSources,
  targets: RecipePreviewInput["recipe"]["targets"],
): RecipePreviewInput => ({
  config: new StackConfig({
    $schema: STACK_CONFIG_SCHEMA_URL,
    name,
    runtime: { _tag: "bun" },
    catalogs,
  }),
  recipe: { targets },
});

const setRegistryMode = (mode: "current" | "outage" | "revised") =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;
    yield* client.get(
      `${window.location.origin}/registry-test/mode?value=${mode}`,
    );
  }).pipe(Effect.provide(FetchHttpClient.layer), Effect.orDie);

const clearCatalogCache = Effect.callback<void>((resume) => {
  const request = indexedDB.deleteDatabase("stack-effect-catalog");
  request.onsuccess = () => resume(Effect.void);
  request.onerror = () => resume(Effect.die(request.error));
});

beforeEach(() =>
  Effect.runPromise(
    Effect.all([clearCatalogCache, setRegistryMode("current")]),
  ),
);

afterEach(() => Effect.runPromise(setRegistryMode("current")));

const cliParity = (
  input: RecipePreviewInput,
  command: string,
  addTarget?: string,
) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;

    const body = yield* Schema.encodeEffect(
      Schema.fromJsonString(
        Schema.Struct({
          input: RecipePreviewInput,
          command: Schema.String,
          addTarget: Schema.optional(Schema.String),
        }),
      ),
    )({ input, command, addTarget });

    const response = yield* client.execute(
      HttpClientRequest.post(
        `${window.location.origin}/registry-test/cli-parity`,
      ).pipe(HttpClientRequest.bodyText(body, "application/json")),
    );

    assert.strictEqual(response.status, 200);

    return yield* Schema.decodeEffect(Schema.fromJsonString(CliParityResult))(
      yield* response.text,
    );
  }).pipe(Effect.provide(FetchHttpClient.layer));

/** A fresh atom registry, and so a fresh worker, as after a page load. */
const makeSession = Effect.gen(function* () {
  const registry = AtomRegistry.make();
  const stopCatalog = registry.mount(catalogAtom);
  const stopPreview = registry.mount(previewAtom);
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => {
      stopPreview();
      stopCatalog();
    }),
  );

  return {
    catalog: ({
      sessionId = 1,
      sources = defaultCatalogSources,
      targets = [],
    }: {
      readonly sessionId?: number;
      readonly sources?: CatalogSources;
      readonly targets?: CatalogAtomRequest["targets"];
    } = {}) => {
      registry.set(catalogAtom, {
        sessionId,
        sources,
        officialUrl: catalogSource(),
        targetIdentityKey: targets.map(({ owner }) => owner.toKey()).join(","),
        targets,
      });

      return AtomRegistry.getResult(registry, catalogAtom, {
        suspendOnWaiting: true,
      });
    },
    preview: (request: PreviewAtomRequest) => {
      registry.set(previewAtom, request);

      return AtomRegistry.getResult(registry, previewAtom, {
        suspendOnWaiting: true,
      });
    },
  };
});

for (const [name, input] of Object.entries(registryParityCases)) {
  it.live(
    `should match CLI files and the expected Blueprint when previewing the ${name} recipe`,
    () =>
      Effect.gen(function* () {
        const session = yield* makeSession;
        yield* session.catalog();

        const browser = yield* session.preview({
          sessionId: 1,
          targetIdentityKey: name,
          input,
        });

        const cli = yield* cliParity(input, browser.preview.command);
        assert.deepEqual(browser.preview.blueprint, cli.expectedBlueprint);
        assert.deepEqual(browser.preview.files, cli.files);
      }).pipe(Effect.scoped),
  );
}

it.live(
  "shares inherited, chosen, and cleared tooling and replays it in the CLI",
  () =>
    Effect.gen(function* () {
      const session = yield* makeSession;
      const source = customSource("project");
      const sources = sourcesOf(source);
      const { catalog } = yield* session.catalog({ sources });

      for (const { lint, flag, generated } of [
        { lint: undefined, flag: undefined, generated: "check.txt" },
        { lint: "oxlint", flag: "--lint oxlint", generated: "oxlint.txt" },
        { lint: "", flag: "--lint ''", generated: undefined },
      ]) {
        const params = new URLSearchParams({
          name: "shared-tooling",
          catalog: `${source.name}=${source.url}`,
          target: "data/:project-local-data",
        });

        if (lint !== undefined) params.set("lint", lint);

        const sourceRecipe = decodeRecipeBuilderUrl(params);
        assert.isUndefined(sourceRecipe.issue);
        const shared = encodeRecipeBuilderUrl(sourceRecipe.initialValues);
        assert.strictEqual(shared.get("lint"), lint ?? null);
        const restored = decodeRecipeBuilderUrl(shared);
        assert.isUndefined(restored.issue);
        const input = toRecipePreviewInput(restored.initialValues, catalog);
        assert.strictEqual(
          input.config.lint,
          lint === "" ? undefined : (lint ?? "check"),
        );

        const { preview } = yield* session.preview({
          sessionId: 1,
          targetIdentityKey: "shared-tooling",
          input,
        });

        if (flag === undefined)
          assert.notInclude(preview.command, "--lint", preview.command);
        else assert.include(preview.command, flag);

        const toolFiles = preview.files
          .filter(({ path }) => path === "check.txt" || path === "oxlint.txt")
          .map(({ path }) => path);

        assert.deepEqual(toolFiles, generated ? [generated] : []);
        const cli = yield* cliParity(input, preview.command);
        assert.deepEqual(cli.files, preview.files);
      }
    }).pipe(Effect.scoped),
);

it.live(
  "should match CLI files and the expected Blueprint when a target is added after create",
  () =>
    Effect.gen(function* () {
      const session = yield* makeSession;
      yield* session.catalog({ sessionId: 10 });

      const base = yield* session.preview({
        sessionId: 10,
        targetIdentityKey: "base",
        input: registryParityCases.bun,
      });

      const input = toRecipePreviewInput({
        ...fullStackRecipeFixture,
        gitEnabled: false,
        targets: [
          ...fullStackRecipeFixture.targets,
          { id: "utility", kind: "package", name: "util", modules: [] },
        ],
      });

      const browser = yield* session.preview({
        sessionId: 10,
        targetIdentityKey: "with-util",
        input,
      });

      const cli = yield* cliParity(input, base.preview.command, "package/util");
      assert.deepEqual(browser.preview.blueprint, cli.expectedBlueprint);

      const addedFiles = (files: typeof cli.files) =>
        files.filter((file) => file.path.startsWith("packages/util/"));

      assert.isAbove(addedFiles(cli.files).length, 0);
      assert.deepEqual(
        addedFiles(browser.preview.files),
        addedFiles(cli.files),
      );
    }).pipe(Effect.scoped),
);

it.live(
  "should use the persisted catalog when the registry is down after a reload",
  () =>
    Effect.gen(function* () {
      yield* Effect.gen(function* () {
        const session = yield* makeSession;
        assert.strictEqual(
          (yield* session.catalog({ sessionId: 20 })).catalog.sources[0]
            ?.freshness,
          "current",
        );
      }).pipe(Effect.scoped);
      yield* setRegistryMode("outage");
      const reloaded = yield* makeSession;

      const [official] = (yield* reloaded.catalog({ sessionId: 21 })).catalog
        .sources;

      assert.strictEqual(official?.name, "official");
      assert.strictEqual(official?.freshness, "cached");
      assert.strictEqual(official?.warning?.kind, "stale");
      assert.strictEqual(official?.warning?.sourceUrl, catalogSource());
    }).pipe(Effect.scoped),
);

it.live(
  "should keep a session usable when its first request is superseded",
  () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const stop = registry.mount(catalogAtom);
      yield* Effect.addFinalizer(() => Effect.sync(stop));

      const request = {
        sessionId: 45,
        sources: defaultCatalogSources,
        officialUrl: catalogSource(),
        targets: [],
      };

      // React StrictMode repeats effects, so the same session is requested twice.
      registry.set(catalogAtom, { ...request, targetIdentityKey: "first" });
      registry.set(catalogAtom, { ...request, targetIdentityKey: "second" });

      const result = yield* AtomRegistry.getResult(registry, catalogAtom, {
        suspendOnWaiting: true,
      });

      assert.strictEqual(result.catalog.sources[0]?.freshness, "current");
    }).pipe(Effect.scoped),
);

it.live("should reject previews when their catalog session was replaced", () =>
  Effect.gen(function* () {
    const session = yield* makeSession;
    yield* session.catalog({ sessionId: 40 });
    yield* session.catalog({ sessionId: 41 });

    const old = yield* Effect.exit(
      session.preview({
        sessionId: 40,
        targetIdentityKey: "old-session",
        input: toRecipePreviewInput(fullStackRecipeFixture),
      }),
    );

    assert.isTrue(Exit.isFailure(old));

    const current = yield* session.preview({
      sessionId: 41,
      targetIdentityKey: "current-session",
      input: toRecipePreviewInput(fullStackRecipeFixture),
    });

    assert.include(current.preview.command, "full-stack-app");
  }).pipe(Effect.scoped),
);

it.live(
  "should keep a session's catalog and previews when a later session sees a revised catalog",
  () =>
    Effect.gen(function* () {
      const sources = sourcesOf(customSource("acme"));

      const input = customOnlyInput("acme-app", sources, [
        {
          target: new TargetIdentity({
            kind: TargetKind.make("api"),
            name: "api",
          }),
          modules: [ModuleId.make("acme-api-rest")],
        },
      ]);

      const session = yield* makeSession;

      const previewFor = (sessionId: number) =>
        session.preview({ sessionId, targetIdentityKey: "revision", input });

      const first = yield* session.catalog({ sessionId: 50, sources });
      const firstPreview = yield* previewFor(50);
      yield* setRegistryMode("revised");
      const stillFirst = yield* session.catalog({ sessionId: 50, sources });
      const stillFirstPreview = yield* previewFor(50);
      const later = yield* session.catalog({ sessionId: 51, sources });
      const laterPreview = yield* previewFor(51);

      const apiIndex = (files: typeof firstPreview.preview.files) =>
        files.find((file) => file.path.endsWith("/src/index.ts"))?.contents ??
        "";

      const apiTitle = (targets: typeof first.catalog.targets) =>
        targets.find((target) => target.kind === "api")?.title;

      assert.deepEqual(stillFirst.catalog.targets, first.catalog.targets);
      assert.strictEqual(apiTitle(later.catalog.targets), "api target revised");
      assert.strictEqual(
        apiIndex(stillFirstPreview.preview.files),
        apiIndex(firstPreview.preview.files),
      );
      assert.notInclude(apiIndex(firstPreview.preview.files), "acme revised");
      assert.include(apiIndex(laterPreview.preview.files), "acme revised");
    }).pipe(Effect.scoped),
);

it.live(
  "should return a generated repository when a recipe crosses the browser Worker boundary",
  () =>
    Effect.gen(function* () {
      const session = yield* makeSession;
      yield* session.catalog();

      const preview = yield* session.preview({
        sessionId: 1,
        targetIdentityKey: "full-stack",
        input: toRecipePreviewInput({
          ...fullStackRecipeFixture,
          targets: fullStackRecipeFixture.targets.map((target) =>
            target.kind === "client-react"
              ? { ...target, name: "sdk/web" }
              : target,
          ),
        }),
      });

      const targetKeys = preview.preview.blueprint.nodes.flatMap((node) =>
        node._tag === "target" ? [node.id] : [],
      );

      const paths = preview.preview.files.map((file) => file.path);

      assert.include(targetKeys, TargetKey.make("client-react/sdk/web"));
      assert.include(targetKeys, TargetKey.make("server/api"));
      assert.include(targetKeys, TargetKey.make("package/domain"));
      assert.include(paths, "stack.effect.json");
      assert.include(
        preview.preview.files.find((file) => file.path === "stack.effect.json")
          ?.contents ?? "",
        STACK_CONFIG_SCHEMA_URL,
      );

      const sdkPackage = preview.preview.files.find(
        (file) => file.path === "apps/sdk/web/package.json",
      );

      assert.isDefined(sdkPackage);
      assert.equal(
        (yield* Schema.decodeEffect(
          Schema.fromJsonString(Schema.Struct({ name: Schema.String })),
        )(sdkPackage.contents)).name,
        "client-react-sdk-web",
      );
      assert.include(paths, "apps/api/package.json");
      assert.include(paths, "packages/domain/package.json");
      assert.include(preview.preview.command, "full-stack-app");
    }).pipe(Effect.scoped),
);

it.live(
  "should return flattened catalog relationships when catalog data crosses the browser Worker boundary",
  () =>
    Effect.gen(function* () {
      const owner = new TargetIdentity({
        kind: TargetKind.make("server-mcp"),
        name: "mcp",
      });

      const session = yield* makeSession;

      const result = yield* session.catalog({
        targets: [{ id: "mcp", owner }],
      });

      const targetModules = result.catalog.targetModules.find(
        (entry) => entry.owner.toKey() === owner.toKey(),
      );

      assert.isDefined(targetModules);
      assert.isNotEmpty(targetModules.modules);

      const parent = targetModules.modules.find(
        (module) => module.id === "mcp-tools",
      );

      assert.isDefined(parent);
      assert.isNotEmpty(parent.children);
      assert.include(
        targetModules.modules.map((module) => module.id),
        parent.children[0]?.moduleId,
      );
      assert.isTrue(
        targetModules.modules.every((module) =>
          module.children.every((child) => typeof child.moduleId === "string"),
        ),
      );
      assert.isNotEmpty(result.catalog.configuration.monorepo);

      const turbo = result.catalog.configuration.monorepo.find(
        (choice) => choice.value === "turbo",
      );

      assert.isDefined(turbo);
      assert.deepEqual(turbo.supportedRuntimes, ["bun", "node"]);
    }).pipe(Effect.scoped),
);

it.live(
  "should report an unsupported Deno module without stopping the preview worker",
  () =>
    Effect.gen(function* () {
      const session = yield* makeSession;
      yield* session.catalog();

      const invalid = yield* Effect.exit(
        session.preview({
          sessionId: 1,
          targetIdentityKey: "deno-turbo",
          input: toRecipePreviewInput({
            ...fullStackRecipeFixture,
            config: {
              ...fullStackRecipeFixture.config,
              runtime: { _tag: "deno" },
              typescript: "6",
              monorepo: "turbo",
              lint: undefined,
              format: undefined,
            },
          }),
        }),
      );

      assert.isTrue(Exit.isFailure(invalid));

      if (Exit.isFailure(invalid)) {
        const failure = Cause.findErrorOption(invalid.cause).pipe(
          Option.getOrUndefined,
        );

        assert.match(
          failure?.message ?? "",
          /does not support module workspace-monorepo-turbo/u,
        );
      }

      const valid = yield* session.preview({
        sessionId: 1,
        targetIdentityKey: "valid-after-deno-turbo",
        input: toRecipePreviewInput(fullStackRecipeFixture),
      });

      assert.include(valid.preview.command, "full-stack-app");
    }).pipe(Effect.scoped),
);

const officialPlusExt = () =>
  toRecipePreviewInput({
    ...fullStackRecipeFixture,
    gitEnabled: false,
    config: {
      ...fullStackRecipeFixture.config,
      name: "ext-app",
      catalogs: sourcesOf(official, customSource("ext")),
    },
    targets: [
      { id: "server", kind: "server", name: "api", modules: ["ext-auth"] },
    ],
    supportSelections: [],
  });

it.live(
  "should compose the official catalog with a custom catalog when the custom catalog extends it",
  () =>
    Effect.gen(function* () {
      const session = yield* makeSession;
      const input = officialPlusExt();

      const { catalog } = yield* session.catalog({
        sessionId: 60,
        sources: input.config.catalogs ?? defaultCatalogSources,
      });

      assert.deepEqual(
        catalog.sources.map(({ name, freshness }) => ({ name, freshness })),
        [
          { name: "official", freshness: "current" },
          { name: "ext", freshness: "current" },
        ],
      );

      const preview = yield* session.preview({
        sessionId: 60,
        targetIdentityKey: "ext",
        input,
      });

      assert.include(
        preview.preview.files.map((file) => file.path),
        "apps/api/src/ext-auth.ts",
      );
      assert.include(
        preview.preview.command,
        `--catalog official --catalog 'ext=${customSource("ext").url}'`,
      );
      const cli = yield* cliParity(input, preview.preview.command);
      assert.deepEqual(preview.preview.blueprint, cli.expectedBlueprint);
      assert.deepEqual(preview.preview.files, cli.files);
    }).pipe(Effect.scoped),
  60_000,
);

it.live(
  "should generate all Labs examples with official targets and reuse saved sources on CLI add",
  () =>
    Effect.gen(function* () {
      const session = yield* makeSession;
      const sources = sourcesOf(official, customSource("labs"));

      const input = customOnlyInput("labs-queue", sources, [
        {
          target: new TargetIdentity({
            kind: TargetKind.make("cli"),
            name: "jobs",
          }),
          modules: [ModuleId.make("cli-persisted-queue")],
        },
        {
          target: new TargetIdentity({
            kind: TargetKind.make("server"),
            name: "api",
          }),
          modules: [ModuleId.make("server-chat-runtime-managed")],
        },
        {
          target: new TargetIdentity({
            kind: TargetKind.make("client-react"),
            name: "web",
          }),
          modules: [ModuleId.make("client-react-web-worker")],
        },
        {
          target: new TargetIdentity({
            kind: TargetKind.make("package-ai"),
            name: "ai",
          }),
          modules: [ModuleId.make("package-ai-toolkit-webfetch")],
        },
      ]);

      yield* session.catalog({ sessionId: 61, sources });

      const { preview } = yield* session.preview({
        sessionId: 61,
        targetIdentityKey: "labs",
        input,
      });

      assert.includeMembers(
        preview.files.map(({ path }) => path),
        [
          "apps/jobs/src/commands/queue.ts",
          "packages/domain/src/SummaryJob.ts",
          "packages/db/src/Database.ts",
          "apps/api/src/runtime/ChatManagedRuntime.ts",
          "apps/web/src/lib/import-validation-worker.ts",
          "packages/ai/src/toolkits/WebFetchToolkit.ts",
          "packages/ai/src/services/AiChatService.ts",
        ],
      );
      assert.include(
        preview.files.find(
          ({ path }) => path === "packages/ai/src/services/AiChatService.ts",
        )?.contents,
        "WebFetchToolkit",
      );

      const cli = yield* cliParity(
        input,
        preview.command,
        "cli/replay:cli-persisted-queue",
      );

      assert.deepEqual(cli.expectedBlueprint, preview.blueprint);
      const files = cli.files.map(({ path }) => path);
      assert.include(files, "apps/replay/src/commands/queue.ts");
      assert.include(files, "apps/jobs/src/commands/queue.ts");
    }).pipe(Effect.scoped),
  60_000,
);

it.live("includes Graph Task Planner in a publishable library", () =>
  Effect.gen(function* () {
    const session = yield* makeSession;
    const sources = sourcesOf(official, customSource("labs"));

    const owner = new TargetIdentity({
      kind: TargetKind.make("package-library"),
      name: "library",
    });

    const input = customOnlyInput("planner-library", sources, [
      {
        target: owner,
        modules: [
          ModuleId.make("package-library-publish"),
          ModuleId.make("package-task-plan"),
        ],
      },
    ]);

    const { catalog } = yield* session.catalog({
      sessionId: 62,
      sources,
      targets: [{ id: "library", owner }],
    });

    const choices = catalog.targetModules.find(
      (entry) => entry.owner.toKey() === owner.toKey(),
    );

    const planner = choices?.modules.find(
      (module) => module.id === "package-task-plan",
    );

    assert.isDefined(planner);
    assert.deepEqual(planner.supportedRuntimes, ["bun", "node", "deno"]);

    const { preview } = yield* session.preview({
      sessionId: 62,
      targetIdentityKey: "planner-library",
      input,
    });

    const root = "packages/library";

    const files = new Map(
      preview.files.map(({ path, contents }) => [path, contents]),
    );

    assert.isTrue(files.has(`${root}/src/TaskPlan.ts`));
    assert.isTrue(files.has(`${root}/scratchpad.ts`));

    const entries = Schema.Record(Schema.String, Schema.String);

    const manifest = yield* Schema.decodeEffect(
      Schema.fromJsonString(
        Schema.Struct({
          dependencies: entries,
          devDependencies: entries,
          exports: entries,
          scripts: entries,
        }),
      ),
    )(files.get(`${root}/package.json`) ?? "");

    assert.deepEqual(manifest.exports, {
      ".": "./dist/index.js",
      "./TaskPlan": "./dist/TaskPlan.js",
    });
    assert.notProperty(manifest.dependencies, "@repo/domain");
    assert.notProperty(manifest.devDependencies, "@repo/domain");
    assert.strictEqual(manifest.scripts["scratch"], "bun scratchpad.ts");
  }).pipe(Effect.scoped),
);

it.live(
  "should label each definition with its catalog when two catalogs are combined",
  () =>
    Effect.gen(function* () {
      const owner = new TargetIdentity({
        kind: TargetKind.make("server"),
        name: "api",
      });

      const session = yield* makeSession;

      const result = yield* session.catalog({
        sources: sourcesOf(official, customSource("ext")),
        targets: [{ id: "server", owner }],
      });

      const modules =
        result.catalog.targetModules.find(
          (entry) => entry.owner.toKey() === owner.toKey(),
        )?.modules ?? [];

      assert.strictEqual(
        modules.find((module) => module.id === "ext-auth")?.source,
        "ext",
      );
      assert.strictEqual(
        result.catalog.targets.find((target) => target.kind === "server")
          ?.source,
        "official",
      );
    }).pipe(Effect.scoped),
);

it.live(
  "should preview a custom catalog when the official catalog is not selected",
  () =>
    Effect.gen(function* () {
      const session = yield* makeSession;
      const catalogs = sourcesOf(customSource("acme"));

      const { catalog } = yield* session.catalog({
        sessionId: 70,
        sources: catalogs,
      });

      assert.deepEqual(
        catalog.sources.map((source) => source.name),
        ["acme"],
      );
      assert.deepEqual(catalog.targets.map((target) => target.kind).sort(), [
        "api",
        "workspace",
      ]);

      const input = customOnlyInput("acme-app", catalogs, [
        {
          target: new TargetIdentity({
            kind: TargetKind.make("api"),
            name: "api",
          }),
          modules: [ModuleId.make("acme-api-rest")],
        },
      ]);

      const preview = yield* session.preview({
        sessionId: 70,
        targetIdentityKey: "acme",
        input,
      });

      const paths = preview.preview.files.map((file) => file.path);
      assert.include(paths, "README.md");
      assert.isTrue(paths.some((path) => path.endsWith("src/rest.ts")));

      const config =
        preview.preview.files.find((file) => file.path === "stack.effect.json")
          ?.contents ?? "";

      assert.include(config, customSource("acme").url);
    }).pipe(Effect.scoped),
);

it.live(
  "should name every catalog involved when two catalogs define the same definition",
  () =>
    Effect.gen(function* () {
      const session = yield* makeSession;

      const failure = rpcFailure(
        yield* Effect.exit(
          session.catalog({
            sessionId: 90,
            sources: sourcesOf(customSource("acme"), customSource("clash")),
          }),
        ),
      );

      assert.isDefined(failure);
      assert.include(
        failure?.issues?.map((issue) => issue.code) ?? [],
        "duplicate-id",
      );
      assert.match(failure?.message ?? "", /acme/u);
      assert.match(failure?.message ?? "", /clash/u);
    }).pipe(Effect.scoped),
);

it.live(
  "should fail the session and name the catalog when a selected catalog has no usable data",
  () =>
    Effect.gen(function* () {
      const session = yield* makeSession;
      const source = customSource("missing");

      const failure = rpcFailure(
        yield* Effect.exit(
          session.catalog({
            sessionId: 110,
            sources: sourcesOf(official, source),
          }),
        ),
      );

      assert.deepEqual(failure?.failedSource, {
        name: "missing",
        sourceUrl: source.url,
      });
      assert.strictEqual(
        failure?.message,
        "Could not load catalog source missing.",
      );
      assert.include(failure?.causes?.[0] ?? "", source.url);
    }).pipe(Effect.scoped),
);

it.live(
  "should report a blocked cross-origin catalog without naming a cause when it sends no CORS headers",
  () =>
    Effect.gen(function* () {
      const origin = new URL(window.location.origin);
      // The fixture sends no CORS headers, so the other loopback name is refused.
      origin.hostname =
        origin.hostname === "localhost" ? "127.0.0.1" : "localhost";

      const source = {
        name: "ext",
        url: new URL("/registry-test/custom/ext.json", origin).toString(),
      };

      const session = yield* makeSession;

      const failure = rpcFailure(
        yield* Effect.exit(
          session.catalog({
            sessionId: 120,
            sources: sourcesOf(official, source),
          }),
        ),
      );

      assert.strictEqual(failure?.failedSource?.name, "ext");
      assert.include(failure?.causes?.[0] ?? "", source.url);
      assert.include(failure?.message ?? "", "may not allow requests");
      assert.notMatch(
        [failure?.message, ...(failure?.causes ?? [])].join("\n"),
        /CORS/u,
      );
    }).pipe(Effect.scoped),
);
