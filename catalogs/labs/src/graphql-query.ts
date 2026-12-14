import { workspaceEffectApis } from "@repo/catalog-official/workspace-effect-apis";
import { defineModules } from "@stack-effect/author/Define";
import { templates } from "@stack-effect/author/Template";
import { labsGuideSection } from "./workspaceGuides";

const template = templates(new URL("../templates/", import.meta.url));
const domain = { kind: "package", name: "domain" };

const queryGuide = labsGuideSection(
  "graphql",
  "graphql-query",
  "GraphQL Query Guide",
  template("./server-graphql-query/graphql.md"),
);

const graphqlEffectApis = workspaceEffectApis(
  "server-graphql-query",
  "GraphQL Query Effect APIs",
  ["effect/http/HttpServerRequest", "effect/http/HttpServerResponse"],
);

export const graphqlQuery = defineModules(import.meta.url, [
  graphqlEffectApis.module,
  queryGuide.module,
  {
    id: "domain-graphql-item",
    title: "GraphQL Item Contracts",
    description:
      "Item shape and missing-item error for the GraphQL query example",
    visibility: "internal",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "identity", identity: domain }],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/CatalogItem.ts",
        contents: template("./domain-graphql-item/src/CatalogItem.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./CatalogItem",
        value: "./src/CatalogItem.ts",
      },
    ],
  },
  {
    id: "server-graphql-query",
    title: "GraphQL Query Endpoint",
    description:
      "Mount an item query backed by an injected Effect lookup service",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "kind", kind: "server" }],
    dependencies: [
      graphqlEffectApis.dependency,
      queryGuide.dependency,
      {
        _tag: "required-module",
        target: "self",
        moduleId: "server-http-api",
      },
      {
        _tag: "required-module",
        target: domain,
        moduleId: "domain-graphql-item",
      },
    ],
    contributions: [
      ...[
        "src/api/GraphQL.ts",
        "src/graphql/schema.ts",
        "src/services/CatalogItems.ts",
      ].map((file) => ({
        _tag: "file" as const,
        path: `{{stack:targetPath}}/${file}`,
        contents: template(`./server-graphql-query/${file}`),
      })),
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "graphql",
        value: "16.15.0",
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "AllRouters",
        functionName: "Layer.mergeAll",
        argument: "GraphQLRoutes",
        import: {
          moduleSpecifier: "./api/GraphQL",
          namedImports: ["GraphQLRoutes"],
        },
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "RouterDependencies",
        functionName: "Layer.mergeAll",
        argument: "CatalogItems.layerMemory",
        import: {
          moduleSpecifier: "./services/CatalogItems",
          namedImports: ["CatalogItems"],
        },
      },
    ],
  },
]);
