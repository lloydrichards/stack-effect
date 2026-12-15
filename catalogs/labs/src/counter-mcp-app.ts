import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { counterContracts, counterServer } from "./cluster-counter";
import {
  browserContributions,
  reactFormContributions,
} from "./cluster-counter-clients";
import {
  AppView,
  ConnectMcpServer,
  FoldkitRenderer,
  LitRenderer,
  mcpServer,
  McpUi,
  ReactRenderer,
} from "./mcp-app";
import { labsGuideSection } from "./workspaceGuides";

const Official = Catalog.external("official");
const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));
const domain = Official.target("package").named("domain");

const mcpGuide = labsGuideSection(
  "cluster",
  "cluster-mcp",
  "Cluster Counter MCP App Guide",
  Catalog.template("templates/server-mcp-counter-app/cluster.md"),
);

const foldkitMain = Catalog.targetPath("src/main.ts");

const foldkitCounter = {
  moduleSpecifier: "./features/counter",
  namespaceImport: "Counter",
};

const McpGuide = Catalog.module(mcpGuide.id, mcpGuide.options);

const CounterMcpContract = Catalog.module("domain-counter-mcp-app", {
  title: "Cluster Counter MCP Tool",
  description: "Shared MCP tool for incrementing a cluster counter",
  visibility: "internal",
  supportedRuntimes: ["bun", "node"],
  on: [domain],
  dependencies: [counterContracts],
  contributions: [
    Catalog.copy(
      "templates/domain-counter-mcp-app/src/CounterMcpApp.ts",
      Catalog.targetPath("src/CounterMcpApp.ts"),
    ),
    pkg.export("./CounterMcpApp", "./src/CounterMcpApp.ts"),
  ],
});

const counterMcpContract = Catalog.requiresModule(CounterMcpContract, {
  on: domain,
});

const CounterApp = Catalog.module("server-mcp-counter-app", {
  title: "Cluster Counter MCP App",
  description:
    "Increment a cluster counter from an MCP tool that the app page renders",
  visibility: "internal",
  supportedRuntimes: ["bun", "node"],
  on: [Official.target("server-mcp")],
  dependencies: [
    mcpGuide.dependency,
    Catalog.requiresModule(AppView),
    counterServer,
    counterMcpContract,
    // The increment tool links to the page of the MCP UI that renders it.
    Catalog.requiresTarget(McpUi.named(""), {
      role: "view",
      fromModule: "mcp-ui-counter-view",
    }),
  ],
  contributions: [
    Catalog.envExample("COUNTER_API_URL", {
      group: "Cluster",
      value: "http://localhost:9000",
    }),
    Catalog.copy(
      "templates/server-mcp-counter-app/src/apps/CounterApp.ts",
      Catalog.targetPath("src/apps/CounterApp.ts"),
    ),
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
    Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
      into: "McpCapabilities",
      from: "./apps/CounterApp",
      name: "CounterApp",
    }),
  ],
});

const CounterView = Catalog.module("mcp-ui-counter-view", {
  title: "Cluster Counter View",
  description:
    "Connect an MCP UI's counter form to the increment tool on its server",
  visibility: "internal",
  supportedRuntimes: ["bun", "node"],
  on: [McpUi],
  dependencies: [
    Catalog.requiresModule(ConnectMcpServer),
    {
      _tag: "required-module",
      target: { kind: mcpServer.kind, name: mcpServer.name },
      role: "server",
      bindingModule: ConnectMcpServer.id,
      moduleId: CounterApp.id,
    },
    counterMcpContract,
  ],
});

const counterView = Catalog.requiresModule(CounterView);

const ReactCounter = Catalog.module("mcp-ui-react-counter", {
  title: "Cluster Counter Form (React)",
  description:
    "Show the cluster counter form when an MCP host renders the increment tool",
  supportedRuntimes: ["bun", "node"],
  on: [McpUi],
  dependencies: [Catalog.requiresModule(ReactRenderer), counterView],
  contributions: [
    ...browserContributions,
    ...reactFormContributions,
    ...[
      "src/components/counter-view.tsx",
      "src/lib/atoms/counter-atom.ts",
      "src/mcp-app/tool-view.tsx",
    ].map((file) =>
      Catalog.copy(
        `templates/mcp-ui-react-counter/${file}`,
        Catalog.targetPath(file),
      ),
    ),
    {
      _tag: "jsx-slot",
      path: Catalog.targetPath("src/app.tsx"),
      slotId: "views",
      content: "<CounterView />",
      import: {
        moduleSpecifier: "./components/counter-view",
        namedImports: ["CounterView"],
      },
    },
  ],
});

const LitCounter = Catalog.module("mcp-ui-lit-counter", {
  title: "Cluster Counter Form (Lit)",
  description:
    "Show the cluster counter form when an MCP host renders the increment tool",
  supportedRuntimes: ["bun", "node"],
  on: [McpUi],
  dependencies: [Catalog.requiresModule(LitRenderer), counterView],
  contributions: [
    ...browserContributions,
    Catalog.copy(
      "templates/mcp-ui-react-counter/src/lib/atoms/counter-atom.ts",
      Catalog.targetPath("src/lib/atoms/counter-atom.ts"),
    ),
    ...[
      "src/components/counter-form.ts",
      "src/components/counter-view.ts",
      "src/mcp-app/tool-view.ts",
    ].map((file) =>
      Catalog.copy(
        `templates/mcp-ui-lit-counter/${file}`,
        Catalog.targetPath(file),
      ),
    ),
    // Lit templates have no JSX, so the view joins the `views` list in `app.ts`.
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/app.ts"),
      targetVariable: "views",
      functionName: "Array.of",
      argument: "counterView",
      import: {
        moduleSpecifier: "./components/counter-view",
        namedImports: ["counterView"],
      },
    },
  ],
});

const FoldkitCounter = Catalog.module("mcp-ui-foldkit-counter", {
  title: "Cluster Counter Form (Foldkit)",
  description:
    "Show the cluster counter form when an MCP host renders the increment tool",
  supportedRuntimes: ["bun", "node"],
  on: [McpUi],
  dependencies: [Catalog.requiresModule(FoldkitRenderer), counterView],
  contributions: [
    ...browserContributions,
    Catalog.copy(
      "templates/mcp-ui-foldkit-counter/src/features/counter.ts",
      Catalog.targetPath("src/features/counter.ts"),
    ),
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
});

export const counterMcpApp = Effect.gen(function* () {
  yield* McpGuide;
  yield* CounterMcpContract;
  yield* CounterApp;
  yield* CounterView;
  yield* ReactCounter;
  yield* LitCounter;
  yield* FoldkitCounter;
});
