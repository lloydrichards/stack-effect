import { EFFECT_VERSION } from "@repo/catalog-official/dependencies";
import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { GraphQLQuery } from "./graphql-query";
import { labsGuideSection } from "./workspaceGuides";

const Official = Catalog.external("official");
const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));
const domain = Official.target("package").named("domain");
const api = Official.target("server").named("api");

const upstreamGuide = labsGuideSection(
  "graphql",
  "graphql-upstream-client",
  "Upstream GraphQL Guide",
  Catalog.template("templates/server-graphql-client/graphql.md"),
);

const UpstreamGuide = Catalog.module(upstreamGuide.id, upstreamGuide.options);

const UpstreamItem = Catalog.module("domain-upstream-item", {
  title: "Upstream Item Contracts",
  description: "Item schema and missing-item error for an upstream lookup",
  visibility: "internal",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [domain],
  contributions: [
    pkg.dependency("effect", EFFECT_VERSION),
    Catalog.copy(
      "templates/domain-upstream-item/src/UpstreamItem.ts",
      Catalog.targetPath("src/UpstreamItem.ts"),
    ),
    pkg.export("./UpstreamItem", "./src/UpstreamItem.ts"),
  ],
});

const GraphQLClient = Catalog.module("server-graphql-client", {
  title: "Upstream GraphQL Client",
  description: "Read one item through the generated GraphQL query server",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [api],
  dependencies: [
    upstreamGuide.dependency,
    Catalog.requiresModule(GraphQLQuery),
    Catalog.requiresModule(UpstreamItem, { on: domain }),
  ],
  contributions: [
    Catalog.envExample("UPSTREAM_GRAPHQL_URL", {
      group: "GraphQL",
    }),
    pkg.dependency("effect", EFFECT_VERSION),
    Catalog.copy(
      "templates/server-graphql-client/src/graphql/Items.ts",
      Catalog.targetPath("src/graphql/Items.ts"),
    ),
    Catalog.copy(
      "templates/server-graphql-client/src/api/UpstreamItems.ts",
      Catalog.targetPath("src/api/UpstreamItems.ts"),
    ),
    Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
      into: "AllRouters",
      from: "./api/UpstreamItems",
      name: "UpstreamItemsRoutes",
    }),
  ],
});

export const graphqlClient = Effect.gen(function* () {
  yield* UpstreamGuide;
  yield* UpstreamItem;
  yield* GraphQLClient;
});
