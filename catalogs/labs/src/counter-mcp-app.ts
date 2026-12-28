import { dependency, Official } from "@repo/catalog-official/linked";
import { exportSource } from "@repo/catalog-official/package-exports";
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

const pkg = Catalog.packageJson();
const domain = Official.target("package").named("domain");

const mcpGuide = labsGuideSection(
  "cluster",
  "cluster-mcp",
  "Cluster Counter MCP App Guide",
  Catalog.template("templates/server-mcp-counter-app/cluster.md"),
);

const foldkitMain = Catalog.targetPath("src/main.ts");

const foldkitFeature = Catalog.typescript(foldkitMain, {
  from: "./features/counter",
  namespace: "Counter",
});

const McpGuide = Catalog.module(mcpGuide);

const CounterMcpContract = Catalog.module("domain-counter-mcp-app", {
  title: "Cluster Counter MCP Tool",
  description: "Shared MCP tool for incrementing a cluster counter",
  visibility: "internal",
  supportedRuntimes: Catalog.bunAndNode,
  on: [domain],
  dependencies: [counterContracts],
  contributions: [
    Catalog.copy(
      "templates/domain-counter-mcp-app/src/CounterMcpApp.ts",
      Catalog.targetPath("src/CounterMcpApp.ts"),
    ),
    exportSource("CounterMcpApp"),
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
  supportedRuntimes: Catalog.bunAndNode,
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
    pkg.workspace("@repo/domain"),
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
  supportedRuntimes: Catalog.bunAndNode,
  on: [McpUi],
  dependencies: [
    Catalog.requiresModule(ConnectMcpServer),
    dependency["required-module"]({
      target: { kind: mcpServer.kind, name: mcpServer.name },
      role: "server",
      bindingModule: ConnectMcpServer.id,
      moduleId: CounterApp.id,
    }),
    counterMcpContract,
  ],
});

const counterView = Catalog.requiresModule(CounterView);

const ReactCounter = Catalog.module("mcp-ui-react-counter", {
  title: "Cluster Counter Form (React)",
  description:
    "Show the cluster counter form when an MCP host renders the increment tool",
  supportedRuntimes: Catalog.bunAndNode,
  on: [McpUi],
  dependencies: [Catalog.requiresModule(ReactRenderer), counterView],
  contributions: [
    ...browserContributions,
    ...reactFormContributions,
    Catalog.copyAll("templates/mcp-ui-react-counter"),
    Catalog.jsxSlot(Catalog.targetPath("src/app.tsx"), {
      slot: "views",
      from: "./components/counter-view",
      name: "CounterView",
    }),
  ],
});

const LitCounter = Catalog.module("mcp-ui-lit-counter", {
  title: "Cluster Counter Form (Lit)",
  description:
    "Show the cluster counter form when an MCP host renders the increment tool",
  supportedRuntimes: Catalog.bunAndNode,
  on: [McpUi],
  dependencies: [Catalog.requiresModule(LitRenderer), counterView],
  contributions: [
    ...browserContributions,
    Catalog.copy(
      "templates/mcp-ui-react-counter/src/lib/atoms/counter-atom.ts",
      Catalog.targetPath("src/lib/atoms/counter-atom.ts"),
    ),
    Catalog.copyAll("templates/mcp-ui-lit-counter"),
    // Lit templates have no JSX, so the view joins the `views` list in `app.ts`.
    Catalog.typescript(Catalog.targetPath("src/app.ts"), {
      from: "./components/counter-view",
      named: ["counterView"],
    }).callArgument({
      target: "views",
      call: "Array.of",
      argument: "counterView",
    }),
  ],
});

const FoldkitCounter = Catalog.module("mcp-ui-foldkit-counter", {
  title: "Cluster Counter Form (Foldkit)",
  description:
    "Show the cluster counter form when an MCP host renders the increment tool",
  supportedRuntimes: Catalog.bunAndNode,
  on: [McpUi],
  dependencies: [Catalog.requiresModule(FoldkitRenderer), counterView],
  contributions: [
    ...browserContributions,
    Catalog.copy(
      "templates/mcp-ui-foldkit-counter/src/features/counter.ts",
      Catalog.targetPath("src/features/counter.ts"),
    ),
    foldkitFeature.objectField({
      target: "Model",
      call: "S.Struct",
      field: "counter",
      value: "Counter.Model",
    }),
    foldkitFeature.callArgument({
      target: "Message",
      call: "S.Union",
      argument: "Counter.GotMessage",
    }),
    foldkitFeature.objectField({
      target: "init",
      call: "Model.make",
      field: "counter",
      value: "Counter.init()",
    }),
    foldkitFeature.objectField({
      target: "update",
      call: "M.tagsExhaustive",
      field: "GotCounterMessage",
      value: `({ message }) => {
          const [counter, commands] = Counter.update(model.counter, message);
          return {
            model: { ...model, counter },
            commands: Command.mapMessages(commands, (message) => Counter.GotMessage({ message })),
          };
        }`,
    }),
    foldkitFeature.callArgument({
      target: "subscriptions",
      call: "Subscription.aggregate",
      argument: "Counter.subscriptions",
    }),
    foldkitFeature.callArgument({
      target: "view",
      call: "Array.of",
      argument:
        "Counter.view(model.counter, (message) => Counter.GotMessage({ message }), h)",
    }),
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
