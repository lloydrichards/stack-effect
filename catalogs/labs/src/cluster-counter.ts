import { EFFECT_VERSION } from "@repo/catalog-official/dependencies";
import { workspaceEffectApis } from "@repo/catalog-official/workspace-effect-apis";
import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { labsGuideSection } from "./workspaceGuides";

const Official = Catalog.external("official");
const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));
const domain = Official.target("package").named("domain");
const api = Official.target("server").named("api");

const apiGuide = labsGuideSection(
  "cluster",
  "cluster-api",
  "Cluster Counter API Guide",
  Catalog.template("templates/server-cluster-counter/cluster.md"),
);

const cliGuide = labsGuideSection(
  "cluster",
  "cluster-cli",
  "Cluster Counter CLI Guide",
  Catalog.template("templates/cli-cluster-counter/cluster.md"),
);

const counterEffectApis = workspaceEffectApis(
  "server-cluster-counter",
  "Cluster Counter Effect APIs",
  [
    "effect/cluster/Entity",
    "effect/cluster/SingleRunner",
    "effect/crypto/Digest",
  ],
  Official.target("workspace"),
);

const ApiGuide = Catalog.module(apiGuide.id, apiGuide.options);

const CliGuide = Catalog.module(cliGuide.id, cliGuide.options);

const CounterEffectApis = Catalog.module(
  counterEffectApis.id,
  counterEffectApis.options,
);

const CounterContracts = Catalog.module("domain-counter-contracts", {
  title: "Cluster Counter Contracts",
  description: "Shared counter data, HTTP endpoint, and entity RPC",
  visibility: "internal",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [domain],
  contributions: [
    Catalog.copy(
      "templates/domain-counter-contracts/src/Counter.ts",
      Catalog.targetPath("src/Counter.ts"),
    ),
    Catalog.copy(
      "templates/domain-counter-contracts/src/CounterApi.ts",
      Catalog.targetPath("src/CounterApi.ts"),
    ),
    Catalog.copy(
      "templates/domain-counter-contracts/src/CounterRpc.ts",
      Catalog.targetPath("src/CounterRpc.ts"),
    ),
    pkg.export("./Counter", "./src/Counter.ts"),
    pkg.export("./CounterApi", "./src/CounterApi.ts"),
    pkg.export("./CounterRpc", "./src/CounterRpc.ts"),
  ],
});

export const counterContracts = Catalog.requiresModule(CounterContracts, {
  on: domain,
});

const CounterServer = Catalog.module("server-cluster-counter", {
  title: "Cluster Counter API",
  description:
    "Host counters keyed by ID on a local Cluster runner in the HTTP server",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [Official.target("server")],
  dependencies: [
    counterEffectApis.dependency,
    apiGuide.dependency,
    Catalog.requiresModule(Official.module("server-http-api")),
    counterContracts,
  ],
  contributions: [
    Catalog.envExample("CLUSTER_DATABASE_FILE", {
      group: "Cluster",
      value: ".cache/cluster-counter.sqlite",
    }),
    Catalog.copy(
      "templates/server-cluster-counter/src/cluster/Counter.ts",
      Catalog.targetPath("src/cluster/Counter.ts"),
    ),
    Catalog.copy(
      "templates/server-cluster-counter/src/cluster/Runner.ts",
      Catalog.targetPath("src/cluster/Runner.ts"),
    ),
    Catalog.copy(
      "templates/server-cluster-counter/src/api/Counter.ts",
      Catalog.targetPath("src/api/Counter.ts"),
    ),
    pkg.dependency("effect", EFFECT_VERSION),
    pkg.dependency(
      "{{stack:#if runtime=bun}}@effect/sql-sqlite-bun{{stack:/if}}{{stack:#if runtime=node}}@effect/sql-sqlite-node{{stack:/if}}{{stack:#if runtime=deno}}@effect/sql-sqlite-node{{stack:/if}}",
      EFFECT_VERSION,
    ),
    Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
      into: "AllRouters",
      from: "./api/Counter",
      name: "CounterRoutes",
    }),
  ],
});

export const counterServer = Catalog.requiresModule(CounterServer, { on: api });

const CounterCli = Catalog.module("cli-cluster-counter", {
  title: "Cluster Counter Command",
  description: "Increment a counter by ID through the server's HTTP API",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [Official.target("cli")],
  dependencies: [cliGuide.dependency, counterContracts, counterServer],
  contributions: [
    Catalog.envExample("COUNTER_SERVER_URL", {
      group: "Cluster",
      value: "http://localhost:9000",
    }),
    Catalog.copy(
      "templates/cli-cluster-counter/src/commands/counter.ts",
      Catalog.targetPath("src/commands/counter.ts"),
    ),
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/index.ts"),
      targetVariable: "AllCommands",
      functionName: "Command.withSubcommands",
      argument: "counter",
      import: {
        moduleSpecifier: "./commands/counter",
        namedImports: ["counter"],
      },
    },
  ],
});

export const clusterCounter = Effect.gen(function* () {
  yield* ApiGuide;
  yield* CliGuide;
  yield* CounterEffectApis;
  yield* CounterContracts;
  yield* CounterServer;
  yield* CounterCli;
});
