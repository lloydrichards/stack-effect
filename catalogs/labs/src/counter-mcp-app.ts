import { defineModules } from "@repo/authoring/Define";
import { templates } from "@repo/authoring/Template";
import {
  browserContributions,
  reactFormContributions,
} from "./cluster-counter-clients";
import { mcpServer } from "./mcp-app";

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
    visibility: "internal",
    supportedRuntimes: ["bun", "node"],
    supportedOn: [{ _tag: "kind", kind: "server-mcp" }],
    dependencies: [
      {
        _tag: "required-module",
        target: "self",
        moduleId: "server-mcp-app-view",
      },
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
    id: "mcp-ui-react-counter",
    title: "Cluster Counter Form",
    description:
      "Show the cluster counter form when an MCP host renders the increment tool",
    supportedRuntimes: ["bun", "node"],
    supportedOn: [{ _tag: "kind", kind: "mcp-ui" }],
    dependencies: [
      {
        _tag: "required-module",
        target: "self",
        moduleId: "mcp-ui-react",
      },
      {
        _tag: "required-module",
        target: "self",
        moduleId: "mcp-ui-connect",
      },
      {
        _tag: "required-module",
        target: mcpServer,
        role: "server",
        bindingModule: "mcp-ui-connect",
        moduleId: "server-mcp-counter-app",
      },
      counterMcpContract,
    ],
    contributions: [
      ...browserContributions,
      ...reactFormContributions,
      // Published Labs catalogs ship the shadcn Base Lyra files without running a Finalize script.
      ...Object.entries({
        "@base-ui/react": "^1.9.0",
        "class-variance-authority": "^0.7.1",
        clsx: "^2.1.1",
        "tailwind-merge": "^3.3.1",
      }).map(([name, value]) => ({
        _tag: "pkg-json-entry" as const,
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies" as const,
        name,
        value,
      })),
      ...[
        "src/components/counter-view.tsx",
        "src/components/ui/button.tsx",
        "src/components/ui/card.tsx",
        "src/components/ui/input.tsx",
        "src/lib/atoms/counter-atom.ts",
        "src/lib/utils.ts",
        "src/mcp-app/tool-view.tsx",
      ].map((file) => ({
        _tag: "file" as const,
        path: `{{stack:targetPath}}/${file}`,
        contents: template(`./mcp-ui-react-counter/${file}`),
      })),
      {
        _tag: "jsx-slot",
        path: "{{stack:targetPath}}/src/app.tsx",
        slotId: "views",
        content: "<CounterView />",
        import: {
          moduleSpecifier: "./components/counter-view",
          namedImports: ["CounterView"],
        },
      },
    ],
  },
]);
