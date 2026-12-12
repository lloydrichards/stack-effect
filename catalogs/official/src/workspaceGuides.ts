import type { ContributionInput, ModuleInput } from "@repo/authoring/Define";
import { templates } from "@repo/authoring/Template";
import type { MarkdownGuideLink } from "@repo/domain/Catalog";

const template = templates(new URL("../templates/", import.meta.url));

export const database = {
  sectionId: "database",
  path: "development/database.md",
  label: "Database",
  description: "Run migrations and check your database connection.",
};

export const telemetry = {
  sectionId: "telemetry",
  path: "development/telemetry.md",
  label: "Telemetry",
  description:
    "Inspect traces, metrics, and logs with the tools installed in this project.",
};

const section = (
  guide: typeof MarkdownGuideLink.Type,
  sectionId: string,
  source: string,
): ContributionInput => ({
  _tag: "markdown-section",
  path: `{{stack:targetPath}}/.docs/${guide.path}`,
  title: guide.label,
  sectionId,
  contents: template(source),
});

export const localGrafanaSection = section(
  telemetry,
  "local-grafana",
  "./workspace-telemetry-lgtm/telemetry.md",
);

export const workspaceGuide = (
  guide: typeof MarkdownGuideLink.Type,
  sectionId: string,
  title: string,
  source: string,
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
    contributions: [section(guide, sectionId, source)],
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
