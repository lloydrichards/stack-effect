import { workspaceEffectApis } from "@repo/catalog-official/workspace-effect-apis";
import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { labsGuideSection } from "./workspaceGuides";

const Official = Catalog.external("official");
const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));
const domain = Official.target("package").named("domain");

const queryGuide = labsGuideSection(
  "graphql",
  "graphql-query",
  "GraphQL Query Guide",
  Catalog.template("templates/server-graphql-query/graphql.md"),
);

const graphqlEffectApis = workspaceEffectApis(
  "server-graphql-query",
  "GraphQL Query Effect APIs",
  ["effect/http/HttpServerRequest", "effect/http/HttpServerResponse"],
  Official.target("workspace"),
);

const GraphqlEffectApis = Catalog.module(
  graphqlEffectApis.id,
  graphqlEffectApis.options,
);

const QueryGuide = Catalog.module(queryGuide.id, queryGuide.options);

const GraphQLItem = Catalog.module("domain-graphql-item", {
  title: "GraphQL Item Contracts",
  description:
    "Item shape and missing-item error for the GraphQL query example",
  visibility: "internal",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [domain],
  contributions: [
    Catalog.copy(
      "templates/domain-graphql-item/src/CatalogItem.ts",
      Catalog.targetPath("src/CatalogItem.ts"),
    ),
    pkg.export("./CatalogItem", "./src/CatalogItem.ts"),
  ],
});

export const GraphQLQuery = Catalog.module("server-graphql-query", {
  title: "GraphQL Query Endpoint",
  description:
    "Mount an item query backed by an injected Effect lookup service",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [Official.target("server")],
  dependencies: [
    graphqlEffectApis.dependency,
    queryGuide.dependency,
    Catalog.requiresModule(Official.module("server-http-api")),
    Catalog.requiresModule(GraphQLItem, { on: domain }),
  ],
  contributions: [
    ...[
      "src/api/GraphQL.ts",
      "src/graphql/schema.ts",
      "src/services/CatalogItems.ts",
    ].map((file) =>
      Catalog.copy(
        `templates/server-graphql-query/${file}`,
        Catalog.targetPath(file),
      ),
    ),
    pkg.dependency("graphql", "16.15.0"),
    Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
      into: "AllRouters",
      from: "./api/GraphQL",
      name: "GraphQLRoutes",
    }),
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/index.ts"),
      targetVariable: "RouterDependencies",
      functionName: "Layer.mergeAll",
      argument: "CatalogItems.layerMemory",
      import: {
        moduleSpecifier: "./services/CatalogItems",
        namedImports: ["CatalogItems"],
      },
    },
  ],
});

export const graphqlQuery = Effect.gen(function* () {
  yield* GraphqlEffectApis;
  yield* QueryGuide;
  yield* GraphQLItem;
  yield* GraphQLQuery;
});
