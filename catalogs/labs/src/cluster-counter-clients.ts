import { Official } from "@repo/catalog-official/linked";
import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { counterContracts, counterServer } from "./cluster-counter";
import { labsGuideSection } from "./workspaceGuides";

const pkg = Catalog.packageJson();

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
  pkg.workspace("@repo/domain"),
  ...Catalog.copyFiles("templates/cluster-counter-client", [
    "src/lib/counter-client.ts",
    "src/lib/counter-history.ts",
  ]),
] as const;

// The MCP App view reuses the form and supplies its own `counter-atom`.
export const reactFormContributions = [
  Catalog.copy(
    "templates/client-react-cluster-counter/src/components/counter-form.tsx",
    Catalog.targetPath("src/components/counter-form.tsx"),
  ),
] as const;

const foldkitMain = Catalog.targetPath("src/main.ts");

const foldkitFeature = Catalog.typescript(foldkitMain, {
  from: "./features/counter",
  namespace: "Counter",
});

const BrowserGuide = Catalog.module(browserGuide);

const ReactCounter = Catalog.module("client-react-cluster-counter", {
  title: "Cluster Counter Form",
  description: "Increment a server-side counter by ID from a React form",
  supportedRuntimes: Catalog.allRuntimes,
  on: [Official.target("client-react")],
  dependencies,
  contributions: [
    Catalog.envExample("VITE_SERVER_URL", {
      group: "Client",
      value: "http://localhost:9000",
    }),
    ...browserContributions,
    ...reactFormContributions,
    Catalog.typescript(Catalog.targetPath("src/lib/atom.ts"), {
      from: "effect/http",
      named: ["FetchHttpClient"],
    }).callArgument({
      target: "RuntimeLayer",
      call: "Layer.mergeAll",
      argument: "FetchHttpClient.layer",
    }),
    Catalog.copy(
      "templates/client-react-cluster-counter/src/lib/atoms/counter-atom.ts",
      Catalog.targetPath("src/lib/atoms/counter-atom.ts"),
    ),
    Catalog.jsxSlot(Catalog.targetPath("src/app.tsx"), {
      slot: "components",
      from: "./components/counter-form",
      name: "CounterForm",
    }),
  ],
});

const FoldkitCounter = Catalog.module("client-foldkit-cluster-counter", {
  title: "Cluster Counter Form",
  description:
    "Increment a server-side counter by ID through a Foldkit command",
  supportedRuntimes: Catalog.allRuntimes,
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
      target: "init",
      call: "Init.compose",
      argument: 'Init.child(Counter, "counter", Counter.GotMessage)',
    }),
    foldkitFeature.callArgument({
      target: "view",
      call: "Views.compose",
      argument:
        "Counter.view(model.counter, (message) => Counter.GotMessage({ message }), h)",
    }),
  ],
});

export const counterClients = Effect.gen(function* () {
  yield* BrowserGuide;
  yield* ReactCounter;
  yield* FoldkitCounter;
});
