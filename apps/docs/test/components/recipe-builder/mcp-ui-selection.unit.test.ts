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

it.effect("keeps automatic MCP server assignments after sharing a recipe", () =>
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

    const assignments = (values: typeof original.initialValues) =>
      toRecipePreviewInput(values, catalog)
        .recipe.bindings?.filter(({ role }) => role === "view")
        .map(({ owner, target }) => [owner.toKey(), target.toKey()]);
    assert.deepEqual(assignments(original.initialValues), [
      ["server-mcp/", "mcp-ui/dashboard"],
      ["server-mcp/server-mcp-2", "mcp-ui/reports"],
    ]);
    assert.deepEqual(
      assignments(reloaded.initialValues),
      assignments(original.initialValues),
    );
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
