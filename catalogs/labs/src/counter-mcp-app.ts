import { defineModules } from "@repo/authoring/Define";
import { templates } from "@repo/authoring/Template";
import {
  browserContributions,
  reactFormContributions,
} from "./cluster-counter-clients";
import { mcpServer, reactView } from "./mcp-app";

const template = templates(new URL("../templates/", import.meta.url));
const domain = { kind: "package", name: "domain" };

const counterMcpContract = {
  _tag: "required-module",
  target: domain,
  moduleId: "domain-counter-mcp-app",
} as const;

export const counterMcpApp = defineModules(import.meta.url, [
  {
    id: "domain-counter-mcp-app",
    title: "Cluster Counter MCP Tool",
    description: "Shared MCP tool for incrementing a cluster counter",
    visibility: "internal",
    supportedRuntimes: ["bun", "node"],
    supportedOn: [{ _tag: "identity", identity: domain }],
    dependencies: [
      {
        _tag: "required-module",
        target: domain,
        moduleId: "domain-counter-contracts",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/CounterMcpApp.ts",
        contents: template("./domain-counter-mcp-app/src/CounterMcpApp.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./CounterMcpApp",
        value: "./src/CounterMcpApp.ts",
      },
    ],
  },
  {
    id: "server-mcp-counter-app",
    title: "Cluster Counter MCP App",
    description:
      "Increment a cluster counter from an MCP tool that the app page renders",
    // Its tool links to the app page, so it comes with a view module that serves one.
    visibility: "internal",
    supportedRuntimes: ["bun", "node"],
    supportedOn: [{ _tag: "kind", kind: "server-mcp" }],
    dependencies: [
      { _tag: "required-module", target: "self", moduleId: "server-mcp-apps" },
      {
        _tag: "required-module",
        target: { kind: "server", name: "api" },
        moduleId: "server-cluster-counter",
      },
      counterMcpContract,
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/apps/CounterApp.ts",
        contents: template("./server-mcp-counter-app/src/apps/CounterApp.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "McpCapabilities",
        functionName: "Layer.mergeAll",
        argument: "CounterApp",
        import: {
          moduleSpecifier: "./apps/CounterApp",
          namedImports: ["CounterApp"],
        },
      },
    ],
  },
  {
    id: "client-react-counter-mcp-app",
    title: "Cluster Counter Form",
    description:
      "Show the cluster counter form when an MCP host renders the increment tool",
    supportedRuntimes: ["bun", "node"],
    supportedOn: [{ _tag: "identity", identity: reactView }],
    dependencies: [
      {
        _tag: "required-module",
        target: "self",
        moduleId: "client-react-mcp-app",
      },
      {
        _tag: "required-module",
        target: mcpServer,
        moduleId: "server-mcp-counter-app",
      },
      counterMcpContract,
    ],
    contributions: [
      ...browserContributions,
      ...reactFormContributions,
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/lib/atoms/counter-atom.ts",
        contents: template(
          "./client-react-counter-mcp-app/src/lib/atoms/counter-atom.ts",
        ),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/components/counter-view.tsx",
        contents: template(
          "./client-react-counter-mcp-app/src/components/counter-view.tsx",
        ),
      },
      {
        _tag: "jsx-slot",
        path: "{{stack:targetPath}}/src/mcp-app/shell.tsx",
        slotId: "views",
        content: "<CounterView />",
        import: {
          moduleSpecifier: "../components/counter-view",
          namedImports: ["CounterView"],
        },
      },
    ],
  },
]);
