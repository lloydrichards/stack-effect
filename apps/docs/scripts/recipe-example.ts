import { MemoryFileSystem } from "@effect-vfs/memory";
import * as BrowserCrypto from "@effect/platform-browser/BrowserCrypto";
import { NodeServices } from "@effect/platform-node";
import { CatalogReader } from "@repo/catalog/Catalog";
import { CatalogDocument, TargetIdentity } from "@repo/domain/Catalog";
import {
  RecipeProviderStrategy,
  encodeRecipeTargetSpecs,
  RecipeTargetString,
  type RecipePreviewInput,
} from "@repo/domain/Recipe";
import { DependencyBinding } from "@repo/domain/Selection";
import { runtimeForPackageManager } from "@repo/domain/StackConfig";
import { RecipePreviewer } from "@repo/scaffold/Apply";
import { BlueprintResolver } from "@repo/scaffold/Blueprint";
import { RecipeResolver } from "@repo/scaffold/Recipe";
import { Cache, Effect, Layer, Path, Schema } from "effect";
import {
  catalogGraph,
  recipeNodeIds,
} from "../app/components/catalog-graph/data";
import { bundleInternalBranches } from "../app/components/catalog-graph/internal-bundles";
import {
  indexSelectionEdges,
  projectSelection,
  selectionPaths,
} from "../app/components/catalog-graph/selection-projection";
import { toRecipePreviewInput } from "../app/components/recipe-builder/form";
import { decodeRecipeBuilderUrl } from "../app/components/recipe-builder/recipe-builder-url";
import { docsOrigin } from "../app/lib/docs-manifest";
import {
  AUTHOR_CATALOG_ASSET_PATH,
  CATALOG_ASSET_PATH,
  generateCatalogRegistryAssets,
  GREETING_CATALOG_ASSET_PATH,
  LABS_CATALOG_ASSET_PATH,
} from "./catalog-registry-assets";
import { BuilderCommand, ExplorerSelection } from "./example-props";

const paths = {
  official: CATALOG_ASSET_PATH,
  labs: LABS_CATALOG_ASSET_PATH,
  author: AUTHOR_CATALOG_ASSET_PATH,
  greeting: GREETING_CATALOG_ASSET_PATH,
} as const;

const assets = Effect.runSync(Effect.cached(generateCatalogRegistryAssets()));

const catalogFor = Effect.fnUntraced(function* (
  names: ReadonlyArray<keyof typeof paths>,
) {
  const documents = yield* assets;

  const catalogs = yield* Effect.forEach(
    names,
    Effect.fnUntraced(function* (name) {
      const document = yield* Schema.decodeEffect(
        Schema.fromJsonString(CatalogDocument),
      )(documents[paths[name]]);

      return { document, source: { name, requires: document.requires ?? [] } };
    }),
  );

  return yield* CatalogReader.makeFromFragments(
    catalogs.map(({ document }) => document),
    {
      sources: catalogs.map(({ source }) => source),
      allowFinalizeScripts: true,
    },
  );
});

const bindingJson = Schema.fromJsonString(DependencyBinding);

const displayBinding = Schema.encodeSync(
  Schema.fromJsonString(DependencyBinding, { space: 2 }),
);

const defaultRunner = { bun: "bunx", node: "npx", deno: "deno" } as const;

const runners = {
  bunx: "bunx stack-effect@latest",
  npx: "npx stack-effect@latest",
  deno: "deno run -A npm:stack-effect@latest",
};

const quote = (text: string) =>
  /^[a-zA-Z0-9_./:,@+-]+$/u.test(text)
    ? text
    : "'" + text.replaceAll("'", "'\\''") + "'";

const commandFor = (
  props: typeof BuilderCommand.Type,
  args: ReadonlyArray<string>,
  input: RecipePreviewInput,
) => {
  const runner = props.runner ?? defaultRunner[input.config.runtime._tag];

  const parts = [
    runners[runner] + " create " + quote(props.name),
    ...args,
    ...(props.flags?.yes ? ["--yes"] : []),
    ...(props.flags?.dryRun ? ["--dry-run"] : []),
    ...(props.flags?.showFiles ? ["--show-files"] : []),
    ...encodeRecipeTargetSpecs(props.targets).map(
      (target) => "--target " + quote(target),
    ),
    ...(input.recipe.bindings ?? []).map(
      (binding) => "--bind-target " + quote(displayBinding(binding)),
    ),
  ];

  const command = parts.join(" ");

  return command.length <= 80 ? command : parts.join(" \\\n  ");
};

const bindingIdentity = (target: TargetIdentity) =>
  target.kind === "workspace"
    ? new TargetIdentity({ kind: target.kind, name: "" })
    : target;

const recipeOptions = (
  props: typeof ExplorerSelection.Type,
  builder: boolean,
) => {
  const name = props.name ?? "my-app";
  const config = props.config ?? {};
  const query = new URLSearchParams({ name });
  const args: Array<string> = [];

  const option = (key: string, value: string | undefined) => {
    if (value === undefined) return;
    query.append(key, value);
    args.push("--" + key + " " + quote(value));
  };

  for (const source of props.catalogs ?? []) {
    option(
      "catalog",
      source === "official"
        ? source
        : source + "=" + docsOrigin + paths[source],
    );
  }

  option("runtime", config.runtime);
  option("package-manager", config.packageManager);

  if (config.packageManager && !config.runtime)
    query.set("runtime", runtimeForPackageManager(config.packageManager));

  for (const key of [
    "typescript",
    "monorepo",
    "lint",
    "format",
    "test",
  ] as const)
    option(key, config[key]);

  for (const signal of config.telemetry ?? []) option("telemetry", signal);

  if (!(config.git ?? builder)) {
    query.set("no-git", "");
    args.push("--no-git");
  }

  return { name, query, args };
};

const recipeFor = Effect.fnUntraced(function* (
  props: typeof ExplorerSelection.Type,
  builder: boolean,
) {
  const { name, query, args } = recipeOptions(props, builder);

  for (const spec of props.targets) {
    const target =
      spec.target.kind === "workspace"
        ? new TargetIdentity({ kind: spec.target.kind, name })
        : spec.target;

    query.append(
      "target",
      yield* Schema.encodeEffect(RecipeTargetString)({ ...spec, target }),
    );
  }

  for (const { from, role, to } of props.bindings ?? []) {
    const [moduleId] = from.modules;

    if (!moduleId) return yield* Effect.fail("Expected a module in from");

    const binding = DependencyBinding.make({
      owner: bindingIdentity(from.target),
      moduleId,
      role,
      target: bindingIdentity(to.target),
    });

    query.append(
      "bind-target",
      yield* Schema.encodeEffect(bindingJson)(binding),
    );
  }

  const decoded = decodeRecipeBuilderUrl(query);

  if (decoded.issue !== undefined) return yield* Effect.fail(decoded.issue);

  return {
    args,
    input: toRecipePreviewInput(decoded.initialValues),
    query: query.toString(),
  };
});

const resolveExplorer = Effect.fnUntraced(function* (
  input: RecipePreviewInput,
) {
  const recipes = yield* RecipeResolver;
  const blueprints = yield* BlueprintResolver;

  const selection = yield* recipes.resolve(input.recipe, {
    config: input.config,
    providerStrategy: RecipeProviderStrategy.cases["fail-on-ambiguous"].make(
      {},
    ),
  });

  yield* blueprints.resolve(selection, input.config);

  const catalog = catalogGraph(yield* CatalogReader);
  const sources = new Set(catalog.nodes.map(({ source }) => source));

  for (const node of catalog.nodes) {
    const name = node.source;

    node.source =
      sources.size > 1 && name
        ? name.charAt(0).toUpperCase() + name.slice(1)
        : undefined;
  }

  const { graph, representative } = bundleInternalBranches(catalog);

  const selected = new Set(
    Array.from(
      recipeNodeIds(input.recipe),
      (id) => representative.get(id) ?? id,
    ),
  );

  const links = selectionPaths(indexSelectionEdges(graph.links), selected);
  const tree = projectSelection(graph, selected, links);

  return {
    routes: tree.routes,
    selected: [...selected],
    required: [...tree.required],
  };
});

const previewLayer = RecipePreviewer.layer.pipe(
  Layer.provide([MemoryFileSystem.layer, Path.layer]),
  Layer.provide(BrowserCrypto.layer),
);

const buildCommand = Effect.fn("Docs.buildCommand")(function* (
  props: typeof BuilderCommand.Type,
) {
  const { args, input, query } = yield* recipeFor(props, true);
  const previewer = yield* RecipePreviewer;

  yield* previewer.preview(input);

  return { command: commandFor(props, args, input), href: "/builder?" + query };
});

const buildSelection = Effect.fn("Docs.buildSelection")(function* (
  props: typeof ExplorerSelection.Type,
) {
  const { input, query } = yield* recipeFor(props, false);
  const tree = yield* resolveExplorer(input);

  return { tree, href: "/explorer?" + query };
});

// Reuse the validated catalogs across pages. Each preview still gets its own filesystem.
const readers = Effect.runSync(
  Cache.make({
    lookup: catalogFor,
    capacity: Object.keys(paths).length,
    requireServicesAt: "lookup",
  }),
);

const catalogsLayer = (props: typeof ExplorerSelection.Type) =>
  Layer.effect(
    CatalogReader,
    Cache.get(readers, props.catalogs ?? ["official"]),
  ).pipe(Layer.provide(NodeServices.layer));

const strict = { onExcessProperty: "error" } as const;

type Command = Effect.Success<ReturnType<typeof buildCommand>>;

type Selection = Effect.Success<ReturnType<typeof buildSelection>>;

export function resolveExample(
  kind: "BuilderCommand",
  attributes: Schema.JsonObject,
): Promise<Command>;
export function resolveExample(
  kind: "ExplorerSelection",
  attributes: Schema.JsonObject,
): Promise<Selection>;
export function resolveExample(
  kind: "BuilderCommand" | "ExplorerSelection",
  attributes: Schema.JsonObject,
): Promise<Command | Selection>;
export function resolveExample(
  kind: "BuilderCommand" | "ExplorerSelection",
  attributes: Schema.JsonObject,
) {
  if (kind === "BuilderCommand") {
    const props = Schema.decodeUnknownSync(BuilderCommand)(attributes, strict);

    return Effect.runPromise(
      buildCommand(props).pipe(
        Effect.provide(previewLayer.pipe(Layer.provide(catalogsLayer(props)))),
      ),
    );
  }

  const props = Schema.decodeUnknownSync(ExplorerSelection)(attributes, strict);

  const layer = Layer.merge(RecipeResolver.layer, BlueprintResolver.layer).pipe(
    Layer.provideMerge(catalogsLayer(props)),
  );

  return Effect.runPromise(buildSelection(props).pipe(Effect.provide(layer)));
}
