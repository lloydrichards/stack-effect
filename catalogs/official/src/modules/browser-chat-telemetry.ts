import { defineModules, type ModuleInput } from "@stack-effect/author/Define";
import { templates } from "@stack-effect/author/Template";

const template = templates(new URL("../../templates/", import.meta.url));
const observabilityTarget = { kind: "package", name: "observability" };

const sourcePaths = {
  "client-react": "src/lib/atoms/chat-atom.ts",
  "client-foldkit": "src/features/chat.ts",
};

export const browserChatSource = (kind: keyof typeof sourcePaths) => {
  const path = sourcePaths[kind];

  return {
    _tag: "file" as const,
    path: `{{stack:targetPath}}/${path}`,
    contents: template(`./${kind}-chat/${path}`),
  };
};

const observerModule = "package-observability-browser-chat";

export const browserChatTelemetryModules = defineModules(import.meta.url, [
  {
    id: observerModule,
    title: "Browser Chat Stream Observer",
    description: "Shared Effect stream instrumentation for browser chat",
    visibility: "internal",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "identity", identity: observabilityTarget }],
    dependencies: [
      {
        _tag: "required-module",
        target: { kind: "package", name: "domain" },
        moduleId: "domain-chat-contracts",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/Chat.ts",
        contents: template("./package-observability-browser-chat/src/Chat.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./Chat",
        value: "./src/Chat.ts",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
      },
    ],
  },
  ...(["client-react", "client-foldkit"] as const).map((kind): ModuleInput => ({
    id: `${kind}-chat-telemetry`,
    title: "Browser Chat Telemetry",
    description: "Record stream outcomes and time to first text for AI Chat",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "kind", kind }],
    dependencies: [
      { _tag: "required-module", target: "self", moduleId: `${kind}-chat` },
      {
        _tag: "required-module",
        target: observabilityTarget,
        moduleId: observerModule,
      },
    ],
    contributions: [
      browserChatSource(kind),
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
