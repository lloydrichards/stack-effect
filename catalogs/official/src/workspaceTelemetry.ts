import type { ContributionInput, ModuleInput } from "@repo/authoring/Define";
import { templates } from "@repo/authoring/Template";

const template = templates(new URL("../templates/", import.meta.url));

const section = (sectionId: string, source: string): ContributionInput => ({
  _tag: "markdown-section",
  path: "{{stack:targetPath}}/.docs/development/telemetry.md",
  title: "Telemetry",
  sectionId,
  contents: template(source),
});

export const localGrafanaSection = section(
  "local-grafana",
  "./workspace-telemetry-lgtm/telemetry.md",
);

const workspaceGuide = (sectionId: string, title: string, source: string) => {
  const id = `workspace-${sectionId}-guide`;

  const module: ModuleInput = {
    id,
    title,
    description:
      "Add the feature's instructions to the workspace telemetry guide",
    visibility: "internal",
    supportedOn: [{ _tag: "kind", kind: "workspace" }],
    supportedRuntimes: ["bun", "node", "deno"],
    dependencies: [],
    contributions: [section(sectionId, source)],
    nextSteps: ["Read .docs/development/telemetry.md in the workspace root."],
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
  "effect-devtools",
  "Effect DevTools Guide",
  "./server-devtools/telemetry.md",
);

export const reactDevToolsGuide = workspaceGuide(
  "react-devtools",
  "React DevTools Tracing Guide",
  "./client-react-devtools/telemetry.md",
);

export const workerTracingGuide = workspaceGuide(
  "worker-tracing",
  "Worker Tracing Guide",
  "./alchemy/cloudflare-worker/telemetry.md",
);
