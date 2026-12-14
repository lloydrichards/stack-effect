import { defineModules, envExample } from "@stack-effect/author/Define";
import { templates } from "@stack-effect/author/Template";
import { labsGuideSection } from "./workspaceGuides";

const template = templates(new URL("../templates/", import.meta.url));

const browserGuide = labsGuideSection(
  "cluster",
  "cluster-browser",
  "Cluster Counter Browser Guide",
  template("./cluster-counter-client/cluster.md"),
);

const dependencies = [
  browserGuide.dependency,
  {
    _tag: "required-module",
    target: { kind: "server", name: "api" },
    moduleId: "server-cluster-counter",
  },
  {
    _tag: "required-module",
    target: { kind: "package", name: "domain" },
    moduleId: "domain-counter-contracts",
  },
] as const;

export const browserContributions = [
  {
    _tag: "pkg-json-entry",
    path: "{{stack:targetPath}}/package.json",
    field: "dependencies",
    name: "@repo/domain",
    value: "{{stack:workspaceDependency}}",
  },
  {
    _tag: "file",
    path: "{{stack:targetPath}}/src/lib/counter-client.ts",
    contents: template("./cluster-counter-client/src/lib/counter-client.ts"),
  },
  {
    _tag: "file",
    path: "{{stack:targetPath}}/src/lib/counter-history.ts",
    contents: template("./cluster-counter-client/src/lib/counter-history.ts"),
  },
] as const;

// The MCP App view reuses the form and supplies its own `counter-atom`.
export const reactFormContributions = [
  {
    _tag: "file",
    path: "{{stack:targetPath}}/src/components/counter-form.tsx",
    contents: template(
      "./client-react-cluster-counter/src/components/counter-form.tsx",
    ),
  },
] as const;

const foldkitMain = "{{stack:targetPath}}/src/main.ts";

const foldkitImport = {
  moduleSpecifier: "./features/counter",
  namespaceImport: "Counter",
};

export const counterClients = defineModules(import.meta.url, [
  browserGuide.module,
  {
    id: "client-react-cluster-counter",
    title: "Cluster Counter Form",
    description: "Increment a server-side counter by ID from a React form",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "kind", kind: "client-react" }],
    dependencies,
    contributions: [
      envExample("VITE_SERVER_URL", {
        group: "Client",
        value: "http://localhost:9000",
      }),
      ...browserContributions,
      ...reactFormContributions,
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/lib/atom.ts",
        targetVariable: "RuntimeLayer",
        functionName: "Layer.mergeAll",
        argument: "FetchHttpClient.layer",
        import: {
          moduleSpecifier: "effect/http",
          namedImports: ["FetchHttpClient"],
        },
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/lib/atoms/counter-atom.ts",
        contents: template(
          "./client-react-cluster-counter/src/lib/atoms/counter-atom.ts",
        ),
      },
      {
        _tag: "jsx-slot",
        path: "{{stack:targetPath}}/src/app.tsx",
        slotId: "components",
        content: "<CounterForm />",
        import: {
          moduleSpecifier: "./components/counter-form",
          namedImports: ["CounterForm"],
        },
      },
    ],
  },
  {
    id: "client-foldkit-cluster-counter",
    title: "Cluster Counter Form",
    description:
      "Increment a server-side counter by ID through a Foldkit command",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "kind", kind: "client-foldkit" }],
    dependencies,
    contributions: [
      envExample("VITE_SERVER_URL", {
        group: "Client",
        value: "http://localhost:9000",
      }),
      ...browserContributions,
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/features/counter.ts",
        contents: template(
          "./client-foldkit-cluster-counter/src/features/counter.ts",
        ),
      },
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
  },
]);
