import { defineModules } from "@repo/authoring/Define";
import { templates } from "@repo/authoring/Template";
import { EFFECT_VERSION } from "@repo/catalog-official/dependencies";
import { workspaceEffectApis } from "@repo/catalog-official/workspace-effect-apis";

const template = templates(new URL("../templates/", import.meta.url));
const domain = { kind: "package", name: "domain" };
const api = { kind: "server", name: "api" };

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
      {
        _tag: "required-module",
        target: "self",
        moduleId: "server-http-api",
      },
      counterContracts,
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/CLUSTER.md",
        contents: template("./server-cluster-counter/CLUSTER.md"),
      },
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
    nextSteps: [
      "Start the Cluster counter from `{{stack:targetPath}}` with `{{stack:#if runtime=deno}}deno task dev{{stack:/if}}{{stack:#if runtime=bun}}bun run dev{{stack:/if}}{{stack:#if runtime=node}}{{stack:runCommand}} dev{{stack:/if}}` and send `POST /counters/a/increment` to the server port (9000 by default). See `{{stack:targetPath}}/CLUSTER.md` for the runner, state lifetime, and extension points.",
    ],
  },
  {
    id: "cli-cluster-counter",
    title: "Cluster Counter Command",
    description: "Increment a counter by ID through the server's HTTP API",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "kind", kind: "cli" }],
    dependencies: [
      counterContracts,
      {
        _tag: "required-module",
        target: api,
        moduleId: "server-cluster-counter",
      },
    ],
    contributions: [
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
    nextSteps: [
      "Start the API server, then run the CLI with `counter a` twice and `counter b` once. See the server's `CLUSTER.md` for the commands. The counts are 1, 2, and 1 on a fresh server. Set `COUNTER_SERVER_URL` if the server uses a URL other than `http://localhost:9000`.",
    ],
  },
]);
