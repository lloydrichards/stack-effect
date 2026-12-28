import { NodeServices } from "@effect/platform-node";
import { assert, it, layer } from "@effect/vitest";
import { buildLabsCatalog } from "@repo/catalog-labs/service";
import { officialCatalogLayerWith } from "@repo/catalog-official/service";
import { CatalogReader } from "@repo/catalog/Catalog";
import { TargetIdentity, TargetKind } from "@repo/domain/Catalog";
import { Effect, Layer } from "effect";
import { toRecipePreviewInput } from "../../../app/components/recipe-builder/form";
import {
  decodeRecipeBuilderUrl,
  encodeRecipeBuilderUrl,
} from "../../../app/components/recipe-builder/recipe-builder-url";
import { recipeCatalogFixture } from "./recipe-fixtures";

const labsRecipe = Effect.fnUntraced(function* (
  targets: ReadonlyArray<string>,
  bindings: ReadonlyArray<string> = [],
) {
  const original = decodeRecipeBuilderUrl(
    new URLSearchParams([
      ["name", "mcp-workspace"],
      ["catalog", "official"],
      ["catalog", "labs=https://catalog.example.test/labs.json"],
      ...targets.map((target) => ["target", target]),
      ...bindings.map((binding) => ["bind-target", binding]),
    ]),
  );

  assert.isUndefined(original.issue);

  const reader = yield* CatalogReader;

  const projection = yield* reader.toBuilderCatalog(
    original.initialValues.targets.map(
      ({ kind, name }) =>
        new TargetIdentity({ kind: TargetKind.make(kind), name }),
    ),
  );

  const catalog = {
    ...projection,
    sources: recipeCatalogFixture.sources,
    configuration: recipeCatalogFixture.configuration,
  };

  return { original, catalog };
});

const catalogs = Layer.unwrap(
  buildLabsCatalog.pipe(
    Effect.provide(NodeServices.layer),
    Effect.map(({ document }) => officialCatalogLayerWith([document])),
  ),
);

layer(catalogs, { timeout: "30 seconds" })("MCP recipes", (it) => {
  it.effect("shares one MCP server between UIs after sharing a recipe", () =>
    Effect.gen(function* () {
      const { original, catalog } = yield* labsRecipe([
        "mcp-ui/reports:mcp-ui-react",
        "mcp-ui/dashboard:mcp-ui-react",
      ]);

      const reloaded = decodeRecipeBuilderUrl(
        encodeRecipeBuilderUrl(original.initialValues),
      );

      assert.isUndefined(reloaded.issue);

      // Both UIs fall back to the default server, so the recipe needs no bindings.
      for (const values of [original.initialValues, reloaded.initialValues]) {
        const { recipe } = toRecipePreviewInput(values, catalog);
        assert.isUndefined(recipe.bindings);
        assert.isFalse(
          recipe.targets.some(({ target }) => target.kind === "server-mcp"),
        );
      }
    }),
  );

  it.effect("gives each Counter UI its own MCP server", () =>
    Effect.gen(function* () {
      const { original, catalog } = yield* labsRecipe([
        "mcp-ui/dashboard:mcp-ui-react,mcp-ui-react-counter",
        "mcp-ui/reports:mcp-ui-react,mcp-ui-react-counter",
      ]);

      const { recipe } = toRecipePreviewInput(original.initialValues, catalog);
      // The Counter's server takes one connected UI, so the second UI needs another server.
      assert.deepEqual(
        recipe.bindings?.map(({ owner, role, target }) => [
          owner.toKey(),
          role,
          target.toKey(),
        ]),
        [["mcp-ui/reports", "server", "server-mcp/server-mcp-2"]],
      );
    }),
  );

  it.effect(
    "moves a saved Counter UI off a server another Counter UI fills",
    () =>
      Effect.gen(function* () {
        const toTools = (name: string) =>
          JSON.stringify({
            owner: { kind: "mcp-ui", name },
            moduleId: "mcp-ui-connect",
            role: "server",
            target: { kind: "server-mcp", name: "tools" },
          });

        const { original, catalog } = yield* labsRecipe(
          [
            "mcp-ui/dashboard:mcp-ui-react,mcp-ui-react-counter",
            "mcp-ui/reports:mcp-ui-react,mcp-ui-react-counter",
            "server-mcp/tools",
          ],
          [toTools("dashboard"), toTools("reports")],
        );

        const { recipe } = toRecipePreviewInput(
          original.initialValues,
          catalog,
        );

        // Reports falls back to the default server, which takes no binding.
        assert.deepEqual(
          recipe.bindings?.map(({ owner, target }) => [
            owner.toKey(),
            target.toKey(),
          ]),
          [["mcp-ui/dashboard", "server-mcp/tools"]],
        );
      }),
  );
});

it("ignores a standalone catalog's unrelated mcp-ui kind", () => {
  const decoded = decodeRecipeBuilderUrl(
    new URLSearchParams({
      name: "custom-workspace",
      catalog: "custom=https://catalog.example.test/custom.json",
      target: "mcp-ui/dashboard:custom-dashboard",
    }),
  );

  assert.isUndefined(decoded.issue);

  const input = toRecipePreviewInput(decoded.initialValues, {
    ...recipeCatalogFixture,
    configuration: { ...recipeCatalogFixture.configuration, git: [] },
    targets: [
      {
        kind: TargetKind.make("mcp-ui"),
        title: "Custom dashboard",
        description: "A standalone dashboard",
        defaultName: undefined,
        supportedRuntimes: undefined,
        requiredModules: [],
      },
    ],
    targetModules: [],
  });

  assert.deepEqual(
    input.recipe.targets.map(({ target }) => target.toKey()),
    ["mcp-ui/dashboard"],
  );
  assert.isUndefined(input.recipe.bindings);
});
