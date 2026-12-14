import { NodeServices } from "@effect/platform-node";
import { assert, beforeAll, describe, it } from "@effect/vitest";
import { CatalogDocument } from "@repo/domain/Catalog";
import { STACK_CONFIG_SCHEMA_URL } from "@repo/domain/StackConfig";
import Ajv2020 from "ajv/dist/2020.js";
import { Effect, Option, Schema } from "effect";
import {
  AUTHOR_CATALOG_ASSET_PATH,
  CATALOG_ASSET_PATH,
  CONFIG_SCHEMA_ASSET_PATH,
  generateCatalogRegistryAssets,
  LABS_CATALOG_ASSET_PATH,
  publishableCatalog,
  type PublishedCatalog,
} from "../scripts/catalog-registry-assets";
import publishedAuthorIds from "./fixtures/published-author-catalog-ids.json";
import publishedIds from "./fixtures/published-catalog-ids.json";

const labsExperimentIds: ReadonlyArray<string> = [
  "client-react-web-worker",
  "package-ai-toolkit-webfetch",
  "server-chat-runtime-managed",
];

const baselineAsset = "/registry/v1/catalog-baseline.json";

describe("catalog registry assets", () => {
  const registryAssets = Effect.runSync(
    Effect.cached(
      generateCatalogRegistryAssets().pipe(Effect.provide(NodeServices.layer)),
    ),
  );

  // Generating all three catalogs reads their templates from disk and can
  // exceed the default test timeout on a busy CI runner.
  beforeAll(() => Effect.asVoid(registryAssets), 30_000);

  const officialIds = {
    targets: publishedIds.targets,
    modules: publishedIds.modules.filter(
      (id) => !labsExperimentIds.includes(id),
    ),
  };

  it.effect.each([
    { asset: CATALOG_ASSET_PATH, ids: officialIds },
    { asset: baselineAsset, ids: officialIds },
    { asset: AUTHOR_CATALOG_ASSET_PATH, ids: publishedAuthorIds },
  ] as const)(
    "should still publish every previously published identifier when $asset is generated",
    ({ asset, ids }) =>
      Effect.gen(function* () {
        const assets = yield* registryAssets;

        const catalog = yield* Schema.decodeEffect(
          Schema.fromJsonString(CatalogDocument),
        )(assets[asset]);

        // Previously published IDs remain available except for the explicit Labs moves.
        assert.includeMembers(
          catalog.targets.map((target) => target.kind),
          ids.targets,
        );
        assert.includeMembers(
          catalog.modules.map((module) => module.id),
          ids.modules,
        );
      }),
  );

  it.effect(
    "guards baseline file seeds and reserves replacement add-ons for the create-only variant",
    () =>
      Effect.gen(function* () {
        const assets = yield* registryAssets;

        const decode = Schema.decodeEffect(
          Schema.fromJsonString(CatalogDocument),
          { onExcessProperty: "error" },
        );

        const baseline = yield* decode(assets[baselineAsset]);
        const current = yield* decode(assets[CATALOG_ASSET_PATH]);

        assert.strictEqual(baseline.catalogId, current.catalogId);
        assert.notInclude(
          baseline.requiredCapabilities,
          "contribution:create-only",
        );
        assert.include(
          current.requiredCapabilities,
          "contribution:create-only",
        );

        const chat = baseline.modules.find(
          ({ id }) => id === "client-react-chat",
        );

        assert.isDefined(chat);

        const seed = chat.contributions.find(({ path }) =>
          path.endsWith("/src/lib/atoms/chat-atom.ts"),
        );

        assert.isDefined(seed);
        assert.propertyVal(seed, "conflictOnModify", true);
        assert.notProperty(seed, "createOnly");
        assert.isFalse(
          baseline.modules.some(
            ({ id }) => id === "client-react-chat-telemetry",
          ),
        );
        assert.isFalse(
          (chat.children ?? []).some(
            ({ moduleId }) => moduleId === "client-react-chat-telemetry",
          ),
        );
        assert.isTrue(
          current.modules.some(
            ({ id }) => id === "client-react-chat-telemetry",
          ),
        );
      }),
  );

  it.effect(
    "moves the published experiments to Labs without duplicating their IDs",
    () =>
      Effect.gen(function* () {
        const assets = yield* registryAssets;

        const decode = Schema.decodeEffect(
          Schema.fromJsonString(CatalogDocument),
        );

        const official = yield* decode(assets[CATALOG_ASSET_PATH]);
        const labs = yield* decode(assets[LABS_CATALOG_ASSET_PATH]);
        const officialIds = official.modules.map(({ id }) => id);
        assert.deepStrictEqual(
          officialIds.filter((id) => labsExperimentIds.includes(id)),
          [],
        );
        assert.deepStrictEqual(labs.requires, ["official"]);
        assert.includeMembers(
          labs.modules.map(({ id }) => id),
          [...labsExperimentIds, "cli-persisted-queue"],
        );
      }),
  );

  it.effect(
    "should accept old and annotated configurations when validated with the hosted Draft 2020-12 schema",
    () =>
      Effect.gen(function* () {
        const assets = yield* registryAssets;

        const schema = yield* Schema.decodeEffect(
          Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)),
        )(assets[CONFIG_SCHEMA_ASSET_PATH]);

        const validate = new Ajv2020().compile(schema);
        const old = { name: "old-project", runtime: { _tag: "bun" } };

        assert.containSubset(schema, {
          $id: STACK_CONFIG_SCHEMA_URL,
          $schema: "https://json-schema.org/draft/2020-12/schema",
        });
        assert.strictEqual(validate(old), true);
        assert.strictEqual(
          validate({ $schema: STACK_CONFIG_SCHEMA_URL, ...old }),
          true,
        );
        assert.strictEqual(
          validate({ ...old, runtime: { _tag: "unknown" } }),
          false,
        );
      }),
  );
});

describe("publishing catalog builds", () => {
  const example: PublishedCatalog = {
    asset: CATALOG_ASSET_PATH,
    workspace: "catalogs/example",
    build: new URL("file:///catalogs/example/dist/catalog.json"),
  };

  const expected = '{"formatVersion":1}\n';

  it.effect(
    "should publish the build when it matches the current catalog",
    () =>
      Effect.gen(function* () {
        assert.strictEqual(
          yield* publishableCatalog(example, Option.some(expected), expected),
          expected,
        );
      }),
  );

  it.effect(
    "should name the workspace to build when its build is missing",
    () =>
      Effect.gen(function* () {
        const missing = yield* Effect.flip(
          publishableCatalog(example, Option.none(), expected),
        );

        assert.strictEqual(missing._tag, "CatalogBuildMissing");
        assert.include(missing.message, example.workspace);
      }),
  );

  it.effect("should refuse to publish a build when it is stale", () =>
    Effect.gen(function* () {
      const stale = yield* Effect.flip(
        publishableCatalog(
          example,
          Option.some('{"formatVersion":0}\n'),
          expected,
        ),
      );

      assert.strictEqual(stale._tag, "CatalogBuildStale");
    }),
  );
});
