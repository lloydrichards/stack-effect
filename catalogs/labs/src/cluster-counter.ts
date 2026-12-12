import { defineModules, envExample } from "@repo/authoring/Define";
import { templates } from "@repo/authoring/Template";
import { EFFECT_VERSION } from "@repo/catalog-official/dependencies";
import { workspaceEffectApis } from "@repo/catalog-official/workspace-effect-apis";
import { labsGuideSection } from "./workspaceGuides";

const template = templates(new URL("../templates/", import.meta.url));
const domain = { kind: "package", name: "domain" };
const api = { kind: "server", name: "api" };

const apiGuide = labsGuideSection(
  "cluster",
  "cluster-api",
  "Cluster Counter API Guide",
  template("./server-cluster-counter/cluster.md"),
);

const cliGuide = labsGuideSection(
  "cluster",
  "cluster-cli",
  "Cluster Counter CLI Guide",
  template("./cli-cluster-counter/cluster.md"),
);

const counterContracts = {
  _tag: "required-module",
  target: domain,
  moduleId: "domain-counter-contracts",
} as const;

const counterEffectApis = workspaceEffectApis(
  "server-cluster-counter",
  "Cluster Counter Effect APIs",
  [
    "effect/cluster/Entity",
    "effect/cluster/SingleRunner",
    "effect/crypto/Digest",
  ],
);

export const clusterCounter = defineModules(import.meta.url, [
  apiGuide.module,
  cliGuide.module,
  counterEffectApis.module,
  {
    id: "domain-counter-contracts",
    title: "Cluster Counter Contracts",
    description: "Shared counter data, HTTP endpoint, and entity RPC",
    visibility: "internal",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "identity", identity: domain }],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/Counter.ts",
        contents: template("./domain-counter-contracts/src/Counter.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/CounterApi.ts",
        contents: template("./domain-counter-contracts/src/CounterApi.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/CounterRpc.ts",
        contents: template("./domain-counter-contracts/src/CounterRpc.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./Counter",
        value: "./src/Counter.ts",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./CounterApi",
        value: "./src/CounterApi.ts",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./CounterRpc",
        value: "./src/CounterRpc.ts",
      },
    ],
  },
  {
    id: "server-cluster-counter",
    title: "Cluster Counter API",
    description:
      "Host counters keyed by ID on a local Cluster runner in the HTTP server",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "kind", kind: "server" }],
    dependencies: [
      counterEffectApis.dependency,
      apiGuide.dependency,
      {
        _tag: "required-module",
        target: "self",
        moduleId: "server-http-api",
      },
      counterContracts,
    ],
    contributions: [
      envExample(
        "CLUSTER_DATABASE_FILE",
        "SQLite file for the cluster counter.",
        ".cache/cluster-counter.sqlite",
      ),
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/cluster/Counter.ts",
        contents: template("./server-cluster-counter/src/cluster/Counter.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/cluster/Runner.ts",
        contents: template("./server-cluster-counter/src/cluster/Runner.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/api/Counter.ts",
        contents: template("./server-cluster-counter/src/api/Counter.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "effect",
        value: EFFECT_VERSION,
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "{{stack:#if runtime=bun}}@effect/sql-sqlite-bun{{stack:/if}}{{stack:#if runtime=node}}@effect/sql-sqlite-node{{stack:/if}}{{stack:#if runtime=deno}}@effect/sql-sqlite-node{{stack:/if}}",
        value: EFFECT_VERSION,
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "AllRouters",
        functionName: "Layer.mergeAll",
        argument: "CounterRoutes",
        import: {
          moduleSpecifier: "./api/Counter",
          namedImports: ["CounterRoutes"],
        },
      },
    ],
  },
  {
    id: "cli-cluster-counter",
    title: "Cluster Counter Command",
    description: "Increment a counter by ID through the server's HTTP API",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "kind", kind: "cli" }],
    dependencies: [
      cliGuide.dependency,
      counterContracts,
      {
        _tag: "required-module",
        target: api,
        moduleId: "server-cluster-counter",
      },
    ],
    contributions: [
      envExample(
        "COUNTER_SERVER_URL",
        "Base URL of the counter API.",
        "http://localhost:9000",
      ),
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/commands/counter.ts",
        contents: template("./cli-cluster-counter/src/commands/counter.ts"),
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
        targetVariable: "AllCommands",
        functionName: "Command.withSubcommands",
        argument: "counter",
        import: {
          moduleSpecifier: "./commands/counter",
          namedImports: ["counter"],
        },
      },
    ],
  },
]);
