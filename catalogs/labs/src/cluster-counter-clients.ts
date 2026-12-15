import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { counterContracts, counterServer } from "./cluster-counter";
import { labsGuideSection } from "./workspaceGuides";

const Official = Catalog.external("official");
const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

const browserGuide = labsGuideSection(
  "cluster",
  "cluster-browser",
  "Cluster Counter Browser Guide",
  Catalog.template("templates/cluster-counter-client/cluster.md"),
);

const dependencies = [
  browserGuide.dependency,
  counterServer,
  counterContracts,
] as const;

export const browserContributions = [
  pkg.dependency("@repo/domain", Catalog.workspaceDependency),
  Catalog.copy(
    "templates/cluster-counter-client/src/lib/counter-client.ts",
    Catalog.targetPath("src/lib/counter-client.ts"),
  ),
  Catalog.copy(
    "templates/cluster-counter-client/src/lib/counter-history.ts",
    Catalog.targetPath("src/lib/counter-history.ts"),
  ),
] as const;

// The MCP App view reuses the form and supplies its own `counter-atom`.
export const reactFormContributions = [
  Catalog.copy(
    "templates/client-react-cluster-counter/src/components/counter-form.tsx",
    Catalog.targetPath("src/components/counter-form.tsx"),
  ),
] as const;

const foldkitMain = Catalog.targetPath("src/main.ts");

const foldkitImport = {
  moduleSpecifier: "./features/counter",
  namespaceImport: "Counter",
};

const BrowserGuide = Catalog.module(browserGuide.id, browserGuide.options);

const ReactCounter = Catalog.module("client-react-cluster-counter", {
  title: "Cluster Counter Form",
  description: "Increment a server-side counter by ID from a React form",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [Official.target("client-react")],
  dependencies,
  contributions: [
    Catalog.envExample("VITE_SERVER_URL", {
      group: "Client",
      value: "http://localhost:9000",
    }),
    ...browserContributions,
    ...reactFormContributions,
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/lib/atom.ts"),
      targetVariable: "RuntimeLayer",
      functionName: "Layer.mergeAll",
      argument: "FetchHttpClient.layer",
      import: {
        moduleSpecifier: "effect/http",
        namedImports: ["FetchHttpClient"],
      },
    },
    Catalog.copy(
      "templates/client-react-cluster-counter/src/lib/atoms/counter-atom.ts",
      Catalog.targetPath("src/lib/atoms/counter-atom.ts"),
    ),
    {
      _tag: "jsx-slot",
      path: Catalog.targetPath("src/app.tsx"),
      slotId: "components",
      content: "<CounterForm />",
      import: {
        moduleSpecifier: "./components/counter-form",
        namedImports: ["CounterForm"],
      },
    },
  ],
});

const FoldkitCounter = Catalog.module("client-foldkit-cluster-counter", {
  title: "Cluster Counter Form",
  description:
    "Increment a server-side counter by ID through a Foldkit command",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [Official.target("client-foldkit")],
  dependencies,
  contributions: [
    Catalog.envExample("VITE_SERVER_URL", {
      group: "Client",
      value: "http://localhost:9000",
    }),
    ...browserContributions,
    Catalog.copy(
      "templates/client-foldkit-cluster-counter/src/features/counter.ts",
      Catalog.targetPath("src/features/counter.ts"),
    ),
    {
      _tag: "ts-object-field",
      path: foldkitMain,
      targetVariable: "Model",
      functionName: "S.Struct",
      field: "counter",
      value: "Counter.Model",
      import: foldkitImport,
    },
    {
      _tag: "ts-call-arg",
      path: foldkitMain,
      targetVariable: "Message",
      functionName: "S.Union",
      argument: "Counter.GotMessage",
      import: foldkitImport,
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
      import: foldkitImport,
    },
    {
      _tag: "ts-call-arg",
      path: foldkitMain,
      targetVariable: "init",
      functionName: "Init.compose",
      argument: 'Init.child(Counter, "counter", Counter.GotMessage)',
      import: foldkitImport,
    },
    {
      _tag: "ts-call-arg",
      path: foldkitMain,
      targetVariable: "view",
      functionName: "Views.compose",
      argument:
        "Counter.view(model.counter, (message) => Counter.GotMessage({ message }), h)",
      import: foldkitImport,
    },
  ],
});

export const counterClients = Effect.gen(function* () {
  yield* BrowserGuide;
  yield* ReactCounter;
  yield* FoldkitCounter;
});
