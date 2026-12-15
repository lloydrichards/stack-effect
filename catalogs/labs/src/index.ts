import { buildOfficialCatalog } from "@repo/catalog-official/service";
import { workspaceEffectApis } from "@repo/catalog-official/workspace-effect-apis";
import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { effectUiModules, EffectUi } from "./client-effect-ui";
import { clusterCounter } from "./cluster-counter";
import { counterClients } from "./cluster-counter-clients";
import { counterMcpApp } from "./counter-mcp-app";
import { discordInteractions } from "./discord-interactions";
import { experiments } from "./experiments";
import { githubIssueWebhook } from "./github-issue-webhook";
import { graphqlClient } from "./graphql-client";
import { graphqlQuery } from "./graphql-query";
import { PublishLibrary, Library } from "./library";
import { mcpApp, McpUi } from "./mcp-app";
import { receiptApp } from "./receipt-app";
import { receiptWorkflow } from "./receipt-workflow";
import { slackBot } from "./slack-bot";

const Official = Catalog.external("official");
const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));
const domain = Official.target("package").named("domain");

const queueEffectApis = workspaceEffectApis(
  "cli-persisted-queue",
  "Persisted Queue Effect APIs",
  ["effect/persistence/PersistedQueue"],
  Official.target("workspace"),
);

const QueueEffectApis = Catalog.module(
  queueEffectApis.id,
  queueEffectApis.options,
);

const SummaryJob = Catalog.module("domain-summary-job", {
  title: "Text Summary Job",
  description: "Shared payload and result for the persisted queue example",
  visibility: "internal",
  supportedRuntimes: ["bun"],
  on: [domain],
  contributions: [
    Catalog.copy(
      "templates/domain-summary-job/src/SummaryJob.ts",
      Catalog.targetPath("src/SummaryJob.ts"),
    ),
    pkg.export("./SummaryJob", "./src/SummaryJob.ts"),
  ],
});

const PersistedQueue = Catalog.module("cli-persisted-queue", {
  title: "Persisted Queue",
  description:
    "Enqueue and consume a text summary in separate CLI processes using SQLite",
  supportedRuntimes: ["bun"],
  on: [Official.target("cli")],
  dependencies: [
    queueEffectApis.dependency,
    Catalog.requiresModule(SummaryJob, { on: domain }),
    Catalog.requiresModule(Official.module("package-db-sqlite"), {
      on: Official.target("package-db").named("db"),
    }),
  ],
  contributions: [
    Catalog.copy(
      "templates/cli-persisted-queue/src/commands/queue.ts",
      Catalog.targetPath("src/commands/queue.ts"),
    ),
    Catalog.copy(
      "templates/cli-persisted-queue/src/jobs/SummaryQueue.ts",
      Catalog.targetPath("src/jobs/SummaryQueue.ts"),
    ),
    ...["enqueue", "consumeOnce"].map((command): Catalog.Edit => ({
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/index.ts"),
      targetVariable: "AllCommands",
      functionName: "Command.withSubcommands",
      argument: command,
      import: {
        moduleSpecifier: "./commands/queue",
        namedImports: [command],
      },
    })),
    ...["@repo/db", "@repo/domain"].map((name) =>
      pkg.dependency(name, Catalog.workspaceDependency),
    ),
  ],
  nextSteps: [
    'Persisted Queue: From the workspace root, run `bun {{stack:targetPath}}/src/index.ts enqueue --id demo-1 "Effect queues persist jobs"`, then `bun {{stack:targetPath}}/src/index.ts consume-once`. Both use the same SQLite file. The consumer waits for a job if the queue is empty.',
  ],
});

const LABS_CATALOG_ID = "stack-effect-labs";

/** The Labs catalog extends the locally built Official catalog. */
export default Catalog.define(
  LABS_CATALOG_ID,
  {
    official: buildOfficialCatalog.pipe(Effect.map(({ document }) => document)),
    finalizeScripts: "allow",
    order: "declaration",
  },
  Effect.gen(function* () {
    yield* Library;
    yield* McpUi;
    yield* EffectUi;

    yield* QueueEffectApis;
    yield* SummaryJob;
    yield* PersistedQueue;
    yield* experiments;
    yield* effectUiModules;
    yield* PublishLibrary;
    yield* graphqlQuery;
    yield* graphqlClient;
    yield* clusterCounter;
    yield* counterClients;
    yield* mcpApp;
    yield* counterMcpApp;
    yield* receiptWorkflow;
    yield* receiptApp;
    yield* discordInteractions;
    yield* githubIssueWebhook;
    yield* slackBot;
  }),
).pipe(Effect.provide(Catalog.BuildRoot.layer("..")));
