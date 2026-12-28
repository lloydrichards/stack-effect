import type { MarkdownGuideLink } from "@repo/domain/Catalog";
import * as Catalog from "@stack-effect/author";
import { Predicate } from "effect";
import { contribution } from "./inputs";

export const database = {
  sectionId: "database",
  path: "development/database.md",
  label: "Database",
  description: "Run migrations and check your database connection.",
};

export const deployment = {
  sectionId: "deployment",
  path: "development/deploying.md",
  label: "Deploying",
  description:
    "Register Cloudflare resources, preview them locally, and deploy with Alchemy.",
};

export const mcp = {
  sectionId: "mcp",
  path: "development/mcp.md",
  label: "MCP",
  description:
    "Connect chat to an MCP server and try the installed tools, resources, or prompts.",
};

export const telemetry = {
  sectionId: "telemetry",
  path: "development/telemetry.md",
  label: "Telemetry",
  description:
    "Inspect traces, metrics, and logs with the tools installed in this project.",
};

const guideLink = (sectionId: string, label: string, description: string) => ({
  sectionId,
  path: `development/${sectionId}.md`,
  label,
  description,
});

export const testing = {
  sectionId: "testing",
  path: "agents/testing.md",
  label: "Testing",
  description: "Set up and run Vitest tests in a package.",
};

export const labsGuides = {
  cluster: guideLink(
    "cluster",
    "Cluster counters",
    "Increment a counter by ID and see when its count resets.",
  ),
  graphql: guideLink(
    "graphql",
    "GraphQL",
    "Query a local item or look it up through an upstream GraphQL service.",
  ),
  webhooks: guideLink(
    "webhooks",
    "Webhooks",
    "Configure and test the installed webhook handlers.",
  ),
  workflows: guideLink(
    "workflows",
    "Receipt workflows",
    "Record, suspend, and resume a receipt workflow.",
  ),
};

export const workspaceGuideSection = (
  guide: typeof MarkdownGuideLink.Type,
  sectionId: string,
  source: string | Catalog.TemplateRef,
): Catalog.ContributionInput =>
  contribution["markdown-section"]({
    path: Catalog.targetPath(`.docs/${guide.path}`),
    title: guide.label,
    sectionId,
    contents: Predicate.isString(source)
      ? Catalog.template(`templates/${source}`)
      : source,
  });

export const localGrafanaSection = workspaceGuideSection(
  telemetry,
  "local-grafana",
  "./workspace-telemetry-lgtm/telemetry.md",
);
