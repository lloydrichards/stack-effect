import { defineModules } from "@repo/authoring/Define";
import { templates } from "@repo/authoring/Template";

const template = templates(new URL("../../templates/", import.meta.url));
const workspace = [{ _tag: "kind", kind: "workspace" }] as const;

export const workspaceTelemetryModules = defineModules(import.meta.url, [
  {
    id: "workspace-telemetry-lgtm",
    title: "Local Grafana (LGTM)",
    description:
      "Inspect OTLP traces, metrics and logs locally with Docker or rootless Podman",
    supportedOn: workspace,
    supportedRuntimes: ["bun", "node", "deno"],
    categories: ["devenv"],
    dependencies: [],
    children: [{ moduleId: "workspace-grafana-mcp", requirement: "optional" }],
    contributions: [
      ...["up", "status", "down"].map((command) => ({
        _tag: "pkg-json-entry" as const,
        path: "{{stack:targetPath}}/package.json",
        field: "scripts" as const,
        name: `telemetry:${command}`,
        value: `bash observability/lgtm/lifecycle.sh ${command}`,
      })),
      ...[
        "lifecycle.sh",
        "dashboards.yaml",
        "dashboards/hello.json",
        "README.md",
      ].map((file) => ({
        _tag: "file" as const,
        path: `{{stack:targetPath}}/observability/lgtm/${file}`,
        contents: template(`./workspace-telemetry-lgtm/${file}`),
        conflictOnModify: true,
      })),
      {
        _tag: "file",
        path: "{{stack:targetPath}}/.gcx.yaml",
        contents: template("./workspace-telemetry-lgtm/gcx.yaml"),
        conflictOnModify: true,
      },
    ],
    nextSteps: [
      "Run `{{stack:runCommand}} telemetry:up` to start local Grafana. Follow observability/lgtm/README.md to inspect a service and add dashboards.",
    ],
  },
  {
    id: "workspace-grafana-mcp",
    title: "Grafana MCP",
    description:
      "Register a read-only MCP connection to local or hosted Grafana",
    supportedOn: workspace,
    supportedRuntimes: ["bun", "node", "deno"],
    categories: ["devenv"],
    dependencies: [],
    contributions: ["grafana.example.json", "README.md"].map((file) => ({
      _tag: "file" as const,
      path: `{{stack:targetPath}}/observability/mcp/${file}`,
      contents: template(`./workspace-grafana-mcp/${file}`),
      conflictOnModify: true,
    })),
    nextSteps: [
      "Register observability/mcp/grafana.example.json in your MCP client and supply a Viewer token. See observability/mcp/README.md.",
    ],
  },
]);
