import {
  index,
  prefix,
  type RouteConfig,
  route,
} from "@react-router/dev/routes";

export default [
  index("content/index.mdx"),
  route("builder/:concept?", "routes/builder.tsx"),
  route("explorer", "routes/catalog-explorer.tsx"),
  route("catalog-explorer", "routes/legacy-catalog-explorer.tsx"),
  route("alchemy", "content/alchemy.mdx"),
  route("getting-started", "content/getting-started.mdx"),
  route("how-it-works", "content/how-it-works.mdx"),
  route("catalog-registry", "content/catalog-registry.mdx"),
  route("publish-catalog-registry", "content/publish-catalog-registry.mdx"),
  route("publish-library", "content/publish-library.mdx"),
  route("use-with-coding-agents", "routes/use-with-coding-agents.tsx"),
  ...prefix("reference/cli", [
    index("content/reference/cli/index.mdx"),
    route("init", "content/reference/cli/init.mdx"),
    route("create", "content/reference/cli/create.mdx"),
    route("add", "content/reference/cli/add.mdx"),
    route("graph", "content/reference/cli/graph.mdx"),
    route("plan", "content/reference/cli/plan.mdx"),
    route("schema", "content/reference/cli/schema.mdx"),
    route("catalog", "content/reference/cli/catalog.mdx"),
    route("skill", "content/reference/cli/skill.mdx"),
  ]),
] satisfies RouteConfig;
