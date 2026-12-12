import type { ContributionInput, ModuleInput } from "@repo/authoring/Define";
import { templates, type TemplateRef } from "@repo/authoring/Template";
import type { MarkdownGuideLink } from "@repo/domain/Catalog";

const template = templates(new URL("../templates/", import.meta.url));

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

export const agentInstructionsSection = (
  sectionId: string,
  contents: TemplateRef,
): ContributionInput => ({
  _tag: "markdown-section",
  path: "{{stack:targetPath}}/AGENTS.md",
  title: "Project instructions",
  sectionId,
  contents,
});

export const workspaceGuideSection = (
  guide: typeof MarkdownGuideLink.Type,
  sectionId: string,
  source: string | TemplateRef,
): ContributionInput => ({
  _tag: "markdown-section",
  path: `{{stack:targetPath}}/.docs/${guide.path}`,
  title: guide.label,
  sectionId,
  contents: typeof source === "string" ? template(source) : source,
});

export const localGrafanaSection = workspaceGuideSection(
  telemetry,
  "local-grafana",
  "./workspace-telemetry-lgtm/telemetry.md",
);

export const workspaceGuide = (
  guide: typeof MarkdownGuideLink.Type,
  sectionId: string,
  title: string,
  source: string | TemplateRef,
) => {
  const id = `workspace-${sectionId}-guide`;

  const module: ModuleInput = {
    id,
    title,
    description: `Add the feature's instructions to the workspace ${guide.label.toLowerCase()} guide`,
    visibility: "internal",
    supportedOn: [{ _tag: "kind", kind: "workspace" }],
    supportedRuntimes: ["bun", "node", "deno"],
    dependencies: [],
    contributions: [workspaceGuideSection(guide, sectionId, source)],
    nextSteps: [`Read .docs/${guide.path} in the workspace root.`],
  };

  return {
    module,
    dependency: {
      _tag: "required-module" as const,
      target: { kind: "workspace", name: "root" },
      moduleId: id,
    },
  };
};

export const devToolsGuide = workspaceGuide(
  telemetry,
  "effect-devtools",
  "Effect DevTools Guide",
  "./server-devtools/telemetry.md",
);

export const reactDevToolsGuide = workspaceGuide(
  telemetry,
  "react-devtools",
  "React DevTools Tracing Guide",
  "./client-react-devtools/telemetry.md",
);

export const workerTracingGuide = workspaceGuide(
  telemetry,
  "worker-tracing",
  "Worker Tracing Guide",
  "./alchemy/cloudflare-worker/telemetry.md",
);
