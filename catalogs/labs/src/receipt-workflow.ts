import { defineModules, envExample } from "@repo/authoring/Define";
import { templates } from "@repo/authoring/Template";
import { workspaceEffectApis } from "@repo/catalog-official/workspace-effect-apis";
import { labsGuideSection } from "./workspaceGuides";

const template = templates(new URL("../templates/", import.meta.url));

const cliGuide = labsGuideSection(
  "workflows",
  "receipt-cli",
  "Receipt CLI Guide",
  template("./cli-workflow-receipt/workflows.md"),
);

const workflow = { kind: "package", name: "workflow" };

export const receiptPollInterval = envExample(
  "ENTITY_MESSAGE_POLL_INTERVAL",
  "How often the durable receipt runner polls storage. Defaults to one second.",
);

const domainDependency = {
  _tag: "required-module",
  target: { kind: "package", name: "domain" },
  moduleId: "domain-receipt-api",
} as const;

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
);

const receiptCliEffectApis = workspaceEffectApis(
  "cli-workflow-receipt",
  "Receipt Command Effect APIs",
  ["effect/crypto/Digest", "effect/workflow/WorkflowEngine"],
);

export const receiptWorkflow = defineModules(import.meta.url, [
  cliGuide.module,
  workflowEffectApis.module,
  receiptCliEffectApis.module,
  {
    id: "package-receipt-workflow",
    title: "Receipt Workflow",
    description:
      "Typed receipt workflow with an injected store and a durable wait",
    visibility: "internal",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "identity", identity: workflow }],
    dependencies: [workflowEffectApis.dependency, domainDependency],
    contributions: [
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/Receipt.ts",
        contents: template("./package-receipt-workflow/src/Receipt.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/ReceiptRuntime.ts",
        contents: template("./package-receipt-workflow/src/ReceiptRuntime.ts"),
      },
      ...["Receipt", "ReceiptRuntime"].map((file) => ({
        _tag: "pkg-json-entry" as const,
        path: "{{stack:targetPath}}/package.json",
        field: "exports" as const,
        name: `./${file}`,
        value: `{{stack:#if noModule=package-library}}./src/${file}.ts{{stack:/if}}{{stack:#if module=package-library}}./dist/${file}.js{{stack:/if}}`,
      })),
    ],
    nextSteps: [
      "{{stack:#if module=package-library}}Run `{{stack:runCommand}} build` in `{{stack:targetPath}}` before running the receipt CLI.{{stack:/if}}",
    ],
  },
  {
    id: "cli-workflow-receipt",
    title: "Receipt Workflow Commands",
    description: "Run a receipt workflow in memory or resume it through SQLite",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "kind", kind: "cli" }],
    dependencies: [
      cliGuide.dependency,
      receiptCliEffectApis.dependency,
      {
        _tag: "required-module",
        target: workflow,
        moduleId: "package-receipt-workflow",
      },
      {
        _tag: "required-module",
        target: { kind: "package-db", name: "db" },
        moduleId: "package-db-sqlite",
      },
    ],
    contributions: [
      receiptPollInterval,
      envExample(
        "RECEIPT_CLI_DATABASE_FILE",
        "SQLite file for durable receipt executions.",
      ),
      envExample(
        "DATABASE_FILE",
        "Legacy fallback for the receipt CLI database file.",
      ),
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "{{stack:#if runtime=deno}}workflow:run{{stack:/if}}",
        value:
          "deno run --env-file=.env --allow-env --allow-net --allow-read --allow-write --allow-ffi src/index.ts",
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/commands/workflow.ts",
        contents: template("./cli-workflow-receipt/src/commands/workflow.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/workflows/ReceiptRuntime.ts",
        contents: template(
          "./cli-workflow-receipt/src/workflows/ReceiptRuntime.ts",
        ),
      },
      ...["@repo/db", "@repo/domain", "@repo/workflow"].map((name) => ({
        _tag: "pkg-json-entry" as const,
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies" as const,
        name,
        value: "{{stack:workspaceDependency}}",
      })),
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "AllCommands",
        functionName: "Command.withSubcommands",
        argument: "workflow",
        import: {
          moduleSpecifier: "./commands/workflow",
          namedImports: ["workflow"],
        },
      },
    ],
  },
]);
