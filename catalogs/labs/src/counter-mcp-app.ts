import { defineModules, envExample } from "@repo/authoring/Define";
import { templates } from "@repo/authoring/Template";
import {
  browserContributions,
  reactFormContributions,
} from "./cluster-counter-clients";
import { mcpServer } from "./mcp-app";
import { labsGuideSection } from "./workspaceGuides";

const template = templates(new URL("../templates/", import.meta.url));
const domain = { kind: "package", name: "domain" };

const mcpGuide = labsGuideSection(
  "cluster",
  "cluster-mcp",
  "Cluster Counter MCP App Guide",
  template("./server-mcp-counter-app/cluster.md"),
);

const foldkitMain = "{{stack:targetPath}}/src/main.ts";

const foldkitCounter = {
  moduleSpecifier: "./features/counter",
  namespaceImport: "Counter",
};

const counterView = {
  _tag: "required-module",
  target: "self",
  moduleId: "mcp-ui-counter-view",
} as const;

const counterMcpContract = {
  _tag: "required-module",
  target: domain,
  moduleId: "domain-counter-mcp-app",
} as const;

export const counterMcpApp = defineModules(import.meta.url, [
  mcpGuide.module,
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
      mcpGuide.dependency,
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
      // The increment tool links to the page of the MCP UI that renders it.
      {
        _tag: "required-target",
        identity: { kind: "mcp-ui", name: "" },
        role: "view",
        fromModule: "mcp-ui-counter-view",
      },
    ],
    contributions: [
      envExample(
        "COUNTER_API_URL",
        "Base URL of the counter API.",
        "http://localhost:9000",
      ),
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
    id: "mcp-ui-counter-view",
    title: "Cluster Counter View",
    description:
      "Connect an MCP UI's counter form to the increment tool on its server",
    visibility: "internal",
    supportedRuntimes: ["bun", "node"],
    supportedOn: [{ _tag: "kind", kind: "mcp-ui" }],
    dependencies: [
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
    contributions: [],
  },
  {
    id: "mcp-ui-react-counter",
    title: "Cluster Counter Form (React)",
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
      counterView,
    ],
    contributions: [
      ...browserContributions,
      ...reactFormContributions,
      ...[
        "src/components/counter-view.tsx",
        "src/lib/atoms/counter-atom.ts",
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
  {
    id: "mcp-ui-lit-counter",
    title: "Cluster Counter Form (Lit)",
    description:
      "Show the cluster counter form when an MCP host renders the increment tool",
    supportedRuntimes: ["bun", "node"],
    supportedOn: [{ _tag: "kind", kind: "mcp-ui" }],
    dependencies: [
      {
        _tag: "required-module",
        target: "self",
        moduleId: "mcp-ui-lit",
      },
      counterView,
    ],
    contributions: [
      ...browserContributions,
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/lib/atoms/counter-atom.ts",
        contents: template(
          "./mcp-ui-react-counter/src/lib/atoms/counter-atom.ts",
        ),
      },
      ...[
        "src/components/counter-form.ts",
        "src/components/counter-view.ts",
        "src/mcp-app/tool-view.ts",
      ].map((file) => ({
        _tag: "file" as const,
        path: `{{stack:targetPath}}/${file}`,
        contents: template(`./mcp-ui-lit-counter/${file}`),
      })),
      // Lit templates have no JSX, so the view joins the `views` list in `app.ts`.
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/app.ts",
        targetVariable: "views",
        functionName: "Array.of",
        argument: "counterView",
        import: {
          moduleSpecifier: "./components/counter-view",
          namedImports: ["counterView"],
        },
      },
    ],
  },
  {
    id: "mcp-ui-foldkit-counter",
    title: "Cluster Counter Form (Foldkit)",
    description:
      "Show the cluster counter form when an MCP host renders the increment tool",
    supportedRuntimes: ["bun", "node"],
    supportedOn: [{ _tag: "kind", kind: "mcp-ui" }],
    dependencies: [
      {
        _tag: "required-module",
        target: "self",
        moduleId: "mcp-ui-foldkit",
      },
      counterView,
    ],
    contributions: [
      ...browserContributions,
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/features/counter.ts",
        contents: template("./mcp-ui-foldkit-counter/src/features/counter.ts"),
      },
      {
        _tag: "ts-object-field",
        path: foldkitMain,
        targetVariable: "Model",
        functionName: "S.Struct",
        field: "counter",
        value: "Counter.Model",
        import: foldkitCounter,
      },
      {
        _tag: "ts-call-arg",
        path: foldkitMain,
        targetVariable: "Message",
        functionName: "S.Union",
        argument: "Counter.GotMessage",
        import: foldkitCounter,
      },
      {
        _tag: "ts-object-field",
        path: foldkitMain,
        targetVariable: "init",
        functionName: "Model.make",
        field: "counter",
        value: "Counter.init()",
        import: foldkitCounter,
      },
      {
        _tag: "ts-object-field",
        path: foldkitMain,
        targetVariable: "update",
        functionName: "M.tagsExhaustive",
        field: "GotCounterMessage",
        value: `({ message }) => {
          const [counter, commands] = Counter.update(model.counter, message);
          return {
            model: { ...model, counter },
            commands: Command.mapMessages(commands, (message) => Counter.GotMessage({ message })),
          };
        }`,
        import: foldkitCounter,
      },
      {
        _tag: "ts-call-arg",
        path: foldkitMain,
        targetVariable: "subscriptions",
        functionName: "Subscription.aggregate",
        argument: "Counter.subscriptions",
        import: foldkitCounter,
      },
      {
        _tag: "ts-call-arg",
        path: foldkitMain,
        targetVariable: "view",
        functionName: "Array.of",
        argument:
          "Counter.view(model.counter, (message) => Counter.GotMessage({ message }), h)",
        import: foldkitCounter,
      },
    ],
  },
]);
