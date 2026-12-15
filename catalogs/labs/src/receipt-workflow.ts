import { workspaceEffectApis } from "@repo/catalog-official/workspace-effect-apis";
import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { labsGuideSection } from "./workspaceGuides";

const Official = Catalog.external("official");
const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

const cliGuide = labsGuideSection(
  "workflows",
  "receipt-cli",
  "Receipt CLI Guide",
  Catalog.template("templates/cli-workflow-receipt/workflows.md"),
);

const workflow = Official.target("package").named("workflow");

export const receiptPollInterval = Catalog.envExample(
  "ENTITY_MESSAGE_POLL_INTERVAL",
  {
    group: "Workflows",
  },
);

const domain = Official.target("package").named("domain");

export const ReceiptApi = Catalog.module("domain-receipt-api", {
  title: "Receipt Workflow Contracts",
  description: "Shared receipt submission and execution status schemas",
  visibility: "internal",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [domain],
  contributions: ["Receipt", "ReceiptApi"].flatMap((file) => [
    Catalog.copy(
      `templates/domain-receipt-api/src/${file}.ts`,
      Catalog.targetPath(`src/${file}.ts`),
    ),
    pkg.export(`./${file}`, `./src/${file}.ts`),
  ]),
});

export const receiptContracts = Catalog.requiresModule(ReceiptApi, {
  on: domain,
});

const workflowEffectApis = workspaceEffectApis(
  "package-receipt-workflow",
  "Receipt Workflow Effect APIs",
  [
    "effect/cluster/ClusterWorkflowEngine",
    "effect/cluster/SingleRunner",
    "effect/sql/SqlError",
    "effect/workflow/Activity",
    "effect/workflow/DurableClock",
    "effect/workflow/Workflow",
  ],
  Official.target("workspace"),
);

const receiptCliEffectApis = workspaceEffectApis(
  "cli-workflow-receipt",
  "Receipt Command Effect APIs",
  ["effect/crypto/Digest", "effect/workflow/WorkflowEngine"],
  Official.target("workspace"),
);

const CliGuide = Catalog.module(cliGuide.id, cliGuide.options);

const WorkflowEffectApis = Catalog.module(
  workflowEffectApis.id,
  workflowEffectApis.options,
);

const ReceiptCliEffectApis = Catalog.module(
  receiptCliEffectApis.id,
  receiptCliEffectApis.options,
);

const ReceiptWorkflow = Catalog.module("package-receipt-workflow", {
  title: "Receipt Workflow",
  description:
    "Typed receipt workflow with an injected store and a durable wait",
  visibility: "internal",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [workflow],
  dependencies: [workflowEffectApis.dependency, receiptContracts],
  contributions: [
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
    Catalog.copy(
      "templates/package-receipt-workflow/src/Receipt.ts",
      Catalog.targetPath("src/Receipt.ts"),
    ),
    Catalog.copy(
      "templates/package-receipt-workflow/src/ReceiptRuntime.ts",
      Catalog.targetPath("src/ReceiptRuntime.ts"),
    ),
    ...["Receipt", "ReceiptRuntime"].map((file) =>
      pkg.export(
        `./${file}`,
        `{{stack:#if noModule=package-library}}./src/${file}.ts{{stack:/if}}{{stack:#if module=package-library}}./dist/${file}.js{{stack:/if}}`,
      ),
    ),
  ],
  nextSteps: [
    "{{stack:#if module=package-library}}Run `{{stack:runCommand}} build` in `{{stack:targetPath}}` before running the receipt CLI.{{stack:/if}}",
  ],
});

export const receiptWorkflowDependency = Catalog.requiresModule(
  ReceiptWorkflow,
  { on: workflow },
);

const ReceiptCli = Catalog.module("cli-workflow-receipt", {
  title: "Receipt Workflow Commands",
  description: "Run a receipt workflow in memory or resume it through SQLite",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [Official.target("cli")],
  dependencies: [
    cliGuide.dependency,
    receiptCliEffectApis.dependency,
    receiptWorkflowDependency,
    Catalog.requiresModule(Official.module("package-db-sqlite"), {
      on: Official.target("package-db").named("db"),
    }),
  ],
  contributions: [
    receiptPollInterval,
    Catalog.envExample("RECEIPT_CLI_DATABASE_FILE", {
      group: "Workflows",
    }),
    Catalog.envExample("DATABASE_FILE", {
      group: "Workflows",
      comment: "Legacy fallback for the receipt CLI database file.",
    }),
    ...Catalog.when(Catalog.User.runtime.is("deno"), [
      pkg.script(
        "workflow:run",
        "deno run --env-file=.env --allow-env --allow-net --allow-read --allow-write --allow-ffi src/index.ts",
      ),
    ]),
    Catalog.copy(
      "templates/cli-workflow-receipt/src/commands/workflow.ts",
      Catalog.targetPath("src/commands/workflow.ts"),
    ),
    Catalog.copy(
      "templates/cli-workflow-receipt/src/workflows/ReceiptRuntime.ts",
      Catalog.targetPath("src/workflows/ReceiptRuntime.ts"),
    ),
    ...["@repo/db", "@repo/domain", "@repo/workflow"].map((name) =>
      pkg.dependency(name, Catalog.workspaceDependency),
    ),
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/index.ts"),
      targetVariable: "AllCommands",
      functionName: "Command.withSubcommands",
      argument: "workflow",
      import: {
        moduleSpecifier: "./commands/workflow",
        namedImports: ["workflow"],
      },
    },
  ],
});

export const receiptWorkflow = Effect.gen(function* () {
  yield* CliGuide;
  yield* WorkflowEffectApis;
  yield* ReceiptCliEffectApis;
  yield* ReceiptWorkflow;
  yield* ReceiptCli;
});
