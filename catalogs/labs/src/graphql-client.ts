import { defineModules, envExample } from "@repo/authoring/Define";
import { templates } from "@repo/authoring/Template";
import { EFFECT_VERSION } from "@repo/catalog-official/dependencies";
import { labsGuideSection } from "./workspaceGuides";

const template = templates(new URL("../templates/", import.meta.url));
const domain = { kind: "package", name: "domain" };
const api = { kind: "server", name: "api" };

const upstreamGuide = labsGuideSection(
  "graphql",
  "graphql-upstream-client",
  "Upstream GraphQL Guide",
  template("./server-graphql-client/graphql.md"),
);

export const graphqlClient = defineModules(import.meta.url, [
  upstreamGuide.module,
  {
    id: "domain-upstream-item",
    title: "Upstream Item Contracts",
    description: "Item schema and missing-item error for an upstream lookup",
    visibility: "internal",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "identity", identity: domain }],
    dependencies: [],
    contributions: [
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "effect",
        value: EFFECT_VERSION,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/UpstreamItem.ts",
        contents: template("./domain-upstream-item/src/UpstreamItem.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./UpstreamItem",
        value: "./src/UpstreamItem.ts",
      },
    ],
  },
  {
    id: "server-graphql-client",
    title: "Upstream GraphQL Client",
    description: "Read one item through the generated GraphQL query server",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "identity", identity: api }],
    dependencies: [
      upstreamGuide.dependency,
      {
        _tag: "required-module",
        target: "self",
        moduleId: "server-graphql-query",
      },
      {
        _tag: "required-module",
        target: domain,
        moduleId: "domain-upstream-item",
      },
    ],
    contributions: [
      envExample(
        "UPSTREAM_GRAPHQL_URL",
        "Override the local GraphQL endpoint.",
      ),
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "effect",
        value: EFFECT_VERSION,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/graphql/Items.ts",
        contents: template("./server-graphql-client/src/graphql/Items.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/api/UpstreamItems.ts",
        contents: template("./server-graphql-client/src/api/UpstreamItems.ts"),
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "AllRouters",
        functionName: "Layer.mergeAll",
        argument: "UpstreamItemsRoutes",
        import: {
          moduleSpecifier: "./api/UpstreamItems",
          namedImports: ["UpstreamItemsRoutes"],
        },
      },
    ],
  },
]);
