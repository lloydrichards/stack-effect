import {
  exportAuthorCatalog,
  publishedAuthorCatalogUrl,
} from "@repo/catalog-author/service";
import {
  exportLabsCatalog,
  publishedLabsCatalogUrl,
} from "@repo/catalog-labs/service";
import {
  buildOfficialCatalog,
  publishedCatalogUrl,
} from "@repo/catalog-official/service";
import { CatalogDocument, type Contribution } from "@repo/domain/Catalog";
import { STACK_CONFIG_SCHEMA_URL, StackConfig } from "@repo/domain/StackConfig";
import { Data, Effect, Option, Schema } from "effect";

export const CATALOG_ASSET_PATH = "/registry/v1/catalog.json";
const BASELINE_CATALOG_ASSET_PATH = "/registry/v1/catalog-baseline.json";
export const AUTHOR_CATALOG_ASSET_PATH = "/registry/v1/author.json";
export const LABS_CATALOG_ASSET_PATH = "/registry/v1/labs.json";
export const CONFIG_SCHEMA_ASSET_PATH = "/schemas/v1/stack.effect.schema.json";

const JsonString = Schema.fromJsonString(Schema.Unknown, { space: 2 });
const CatalogJson = Schema.fromJsonString(CatalogDocument);

// These add-ons replace a seed provided by a dependency. The baseline planner
// requires both contributions to agree, so it cannot offer those replacements.
const createOnlyModules = new Set([
  "cli-chat-mcp-telemetry",
  "client-foldkit-chat-telemetry",
  "client-foldkit-ws-presence-telemetry",
  "client-react-chat-telemetry",
  "client-react-ws-presence-telemetry",
  "server-chat-mcp-telemetry",
]);

const baselineContribution = (contribution: Contribution): Contribution => {
  if (contribution._tag !== "file") return contribution;

  const { createOnly, ...file } = contribution;

  if (!createOnly) return file;

  const seed = { ...file, conflictOnModify: true };
  delete seed.previousContents;

  return seed;
};

const baselineCatalog = (document: CatalogDocument): CatalogDocument => ({
  ...document,
  requiredCapabilities: document.requiredCapabilities.filter(
    (capability) => capability !== "contribution:create-only",
  ),
  targets: document.targets.map((target) => ({
    ...target,
    contributions: target.contributions.map(baselineContribution),
  })),
  modules: document.modules
    .filter(({ id }) => !createOnlyModules.has(id))
    .map((module) => {
      const baseline = {
        ...module,
        contributions: module.contributions.map(baselineContribution),
      };

      if (module.children === undefined) return baseline;

      return {
        ...baseline,
        children: module.children.filter(
          ({ moduleId }) => !createOnlyModules.has(moduleId),
        ),
      };
    }),
});

export const generateCatalogRegistryAssets = Effect.fn(
  "Docs.generateCatalogRegistryAssets",
)(function* () {
  const { document, json: catalog } = yield* buildOfficialCatalog;

  const baseline = yield* Schema.encodeEffect(CatalogJson)(
    baselineCatalog(document),
  );

  const author = yield* exportAuthorCatalog;
  const labs = yield* exportLabsCatalog;

  const configSchema = {
    ...Schema.toStandardJSONSchemaV1(StackConfig)["~standard"].jsonSchema.input(
      {
        target: "draft-2020-12",
      },
    ),
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: STACK_CONFIG_SCHEMA_URL,
  };

  const encodedSchema = yield* Schema.encodeEffect(JsonString)(configSchema);

  return {
    [CATALOG_ASSET_PATH]: catalog,
    [BASELINE_CATALOG_ASSET_PATH]: baseline,
    [AUTHOR_CATALOG_ASSET_PATH]: author,
    [LABS_CATALOG_ASSET_PATH]: labs,
    [CONFIG_SCHEMA_ASSET_PATH]: `${encodedSchema}\n`,
  };
});

/** A catalog the site hosts, with the workspace whose build it publishes. */
export type PublishedCatalog = {
  readonly asset:
    | typeof CATALOG_ASSET_PATH
    | typeof AUTHOR_CATALOG_ASSET_PATH
    | typeof LABS_CATALOG_ASSET_PATH;
  readonly workspace: string;
  readonly build: URL;
};

export const publishedCatalogs: ReadonlyArray<PublishedCatalog> = [
  {
    asset: CATALOG_ASSET_PATH,
    workspace: "catalogs/official",
    build: publishedCatalogUrl,
  },
  {
    asset: AUTHOR_CATALOG_ASSET_PATH,
    workspace: "catalogs/author",
    build: publishedAuthorCatalogUrl,
  },
  {
    asset: LABS_CATALOG_ASSET_PATH,
    workspace: "catalogs/labs",
    build: publishedLabsCatalogUrl,
  },
];

class CatalogBuildMissing extends Data.TaggedError("CatalogBuildMissing")<{
  readonly catalog: PublishedCatalog;
}> {
  override get message(): string {
    return `No built catalog for ${this.catalog.asset}; run \`bun run --cwd ${this.catalog.workspace} build\` first.`;
  }
}

class CatalogBuildStale extends Data.TaggedError("CatalogBuildStale")<{
  readonly catalog: PublishedCatalog;
}> {
  override get message(): string {
    return `The built catalog for ${this.catalog.asset} is out of date; run \`bun run --cwd ${this.catalog.workspace} build\` first.`;
  }
}

/**
 * Publish a catalog workspace's build output only when it matches the
 * definitions checked in this run, so the site never serves a stale build.
 */
export const publishableCatalog = (
  catalog: PublishedCatalog,
  built: Option.Option<string>,
  expected: string,
): Effect.Effect<string, CatalogBuildMissing | CatalogBuildStale> =>
  Option.match(built, {
    onNone: () => Effect.fail(new CatalogBuildMissing({ catalog })),
    onSome: (source) =>
      source === expected
        ? Effect.succeed(source)
        : Effect.fail(new CatalogBuildStale({ catalog })),
  });
