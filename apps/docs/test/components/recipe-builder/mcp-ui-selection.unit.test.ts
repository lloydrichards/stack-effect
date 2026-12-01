import { assert, it } from "@effect/vitest";
import { buildLabsCatalog } from "@repo/catalog-labs/service";
import { officialCatalogLayerWith } from "@repo/catalog-official/service";
import { CatalogReader } from "@repo/catalog/Catalog";
import { TargetIdentity, TargetKind } from "@repo/domain/Catalog";
import { Effect } from "effect";
import { toRecipePreviewInput } from "../../../app/components/recipe-builder/form";
import {
  decodeRecipeBuilderUrl,
  encodeRecipeBuilderUrl,
} from "../../../app/components/recipe-builder/recipe-builder-url";
import { recipeCatalogFixture } from "./recipe-fixtures";

it.effect("shares one MCP server between UIs after sharing a recipe", () =>
  Effect.gen(function* () {
    const params = new URLSearchParams([
      ["name", "mcp-workspace"],
      ["catalog", "official"],
      ["catalog", "labs=https://catalog.example.test/labs.json"],
      ["target", "mcp-ui/reports:mcp-ui-react"],
      ["target", "mcp-ui/dashboard:mcp-ui-react"],
    ]);
    const original = decodeRecipeBuilderUrl(params);
    assert.isUndefined(original.issue);
    const reloaded = decodeRecipeBuilderUrl(
      encodeRecipeBuilderUrl(original.initialValues),
    );
    assert.isUndefined(reloaded.issue);

    const { document } = yield* buildLabsCatalog;
    const projection = yield* Effect.gen(function* () {
      const catalog = yield* CatalogReader;
      return yield* catalog.toBuilderCatalog(
        original.initialValues.targets.map(
          ({ kind, name }) =>
            new TargetIdentity({ kind: TargetKind.make(kind), name }),
        ),
      );
    }).pipe(Effect.provide(officialCatalogLayerWith([document])));
    const catalog = {
      ...projection,
      sources: recipeCatalogFixture.sources,
      configuration: recipeCatalogFixture.configuration,
    };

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
