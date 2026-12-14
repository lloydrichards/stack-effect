import { defineModules, type ModuleInput } from "@stack-effect/author/Define";
import { templates } from "@stack-effect/author/Template";

const template = templates(new URL("../../templates/", import.meta.url));
const observabilityTarget = { kind: "package", name: "observability" };

const sourcePaths = {
  "client-react": "src/lib/web-socket-client.ts",
  "client-foldkit": "src/services/ws-client.ts",
};

export const browserPresenceSource = (kind: keyof typeof sourcePaths) => {
  const path = sourcePaths[kind];

  return {
    _tag: "file" as const,
    path: `{{stack:targetPath}}/${path}`,
    contents: template(`./${kind}-ws-presence/${path}`),
  };
};

const hooksModule = "package-observability-presence";

export const browserPresenceTelemetryModules = defineModules(import.meta.url, [
  {
    id: hooksModule,
    title: "WebSocket Presence Hooks",
    description: "Shared Effect RPC telemetry hooks for browser Presence",
    visibility: "internal",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "identity", identity: observabilityTarget }],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/Presence.ts",
        contents: template("./package-observability-presence/src/Presence.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./Presence",
        value: "./src/Presence.ts",
      },
    ],
  },
  ...(["client-react", "client-foldkit"] as const).map((kind): ModuleInput => ({
    id: `${kind}-ws-presence-telemetry`,
    title: "WebSocket Presence Telemetry",
    description:
      "Record browser socket retries and ping timeouts for WebSocket Presence",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "kind", kind }],
    dependencies: [
      {
        _tag: "required-module",
        target: "self",
        moduleId: `${kind}-ws-presence`,
      },
      {
        _tag: "required-module",
        target: observabilityTarget,
        moduleId: hooksModule,
      },
    ],
    contributions: [
      browserPresenceSource(kind),
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/observability",
        value: "{{stack:workspaceDependency}}",
      },
    ],
  })),
]);
