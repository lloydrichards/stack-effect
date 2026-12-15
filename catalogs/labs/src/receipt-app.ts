import { workspaceEffectApis } from "@repo/catalog-official/workspace-effect-apis";
import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import {
  ReceiptApi,
  receiptContracts,
  receiptPollInterval,
  receiptWorkflowDependency,
} from "./receipt-workflow";
import { labsGuideSection } from "./workspaceGuides";

const Official = Catalog.external("official");
const pkg = Catalog.packageJson();

const apiGuide = labsGuideSection(
  "workflows",
  "receipt-api",
  "Receipt API Guide",
  Catalog.template("templates/server-workflow-receipt/workflows.md"),
);

const browserGuide = labsGuideSection(
  "workflows",
  "receipt-browser",
  "Browser Receipt Guide",
  Catalog.template("templates/workflow-receipt-client/workflows.md"),
);

const server = Official.target("server").named("api");
const database = Official.target("package-db").named("db");

const browserClient = Catalog.copy(
  "templates/workflow-receipt-client/src/lib/receipt-client.ts",
  Catalog.targetPath("src/lib/receipt-client.ts"),
);

const browserHistory = Catalog.copy(
  "templates/workflow-receipt-client/src/lib/receipt-history.ts",
  Catalog.targetPath("src/lib/receipt-history.ts"),
);

const foldkitMain = Catalog.targetPath("src/main.ts");

const foldkitFeature = Catalog.typescript(foldkitMain, {
  from: "./features/receipt",
  namespace: "Receipt",
});

const receiptEffectApis = workspaceEffectApis(
  "server-workflow-receipt",
  "Receipt Endpoint Effect APIs",
  ["effect/crypto/Digest", "effect/workflow/WorkflowEngine"],
  Official.target("workspace"),
);

const ApiGuide = Catalog.module(apiGuide);

const BrowserGuide = Catalog.module(browserGuide);

const ReceiptEffectApis = Catalog.module(receiptEffectApis);

const ReceiptDatabase = Catalog.module("package-db-receipt-workflow", {
  title: "Receipt Workflow Database",
  description: "SQL storage configuration for the receipt workflow",
  visibility: "internal",
  supportedRuntimes: Catalog.allRuntimes,
  on: [database],
  dependencies: [
    {
      _tag: "required-capability",
      target: { kind: database.kind, name: database.name },
      capability: "db-sql",
    },
  ],
  contributions: [
    Catalog.copy(
      "templates/package-db-receipt-workflow/src/ReceiptDatabase.ts",
      Catalog.targetPath("src/ReceiptDatabase.ts"),
    ),
    pkg.export("./ReceiptDatabase", "./src/ReceiptDatabase.ts"),
  ],
});

const ReceiptServer = Catalog.module("server-workflow-receipt", {
  title: "Receipt Workflow API",
  description:
    "Start and poll a receipt workflow through the existing HTTP server",
  supportedRuntimes: Catalog.allRuntimes,
  on: [Official.target("server")],
  dependencies: [
    apiGuide.dependency,
    receiptEffectApis.dependency,
    receiptContracts,
    Catalog.requiresModule(Official.module("server-http-api")),
    Catalog.requiresModule(Official.module("server-sqlite-dev-permission")),
    receiptWorkflowDependency,
    Catalog.requiresModule(ReceiptDatabase, {
      on: database,
      role: "database",
    }),
  ],
  contributions: [
    receiptPollInterval,
    {
      ...Catalog.envExample("WORKFLOW_DATABASE_FILE", {
        group: "Workflows",
      }),
      whenDependency: { role: "database", moduleId: "package-db-sqlite" },
    },
    ...[
      Catalog.envExample("DATABASE_URL", {
        group: "Database",
        value:
          "postgres://stack_effect:stack_effect@localhost:5432/stack_effect",
      }),
      Catalog.envExample("DATABASE_MAX_CONNECTIONS", {
        group: "Database",
        value: "10",
      }),
    ].map((entry) => ({
      ...entry,
      whenDependency: { role: "database", moduleId: "package-db-postgres" },
    })),
    ...Catalog.copyFiles("templates/server-workflow-receipt", [
      "src/api/Receipt.ts",
      "src/workflows/ReceiptRuntime.ts",
    ]),
    pkg.workspace("@repo/workflow"),
    pkg.workspace("@repo/db"),
    Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
      into: "AllRouters",
      from: "./api/Receipt",
      name: "ReceiptRoutes",
    }),
  ],
});

const workflowServer = Catalog.requiresModule(ReceiptServer, {
  on: server,
});

const ReactReceipt = Catalog.module("client-react-workflow-receipt", {
  title: "Receipt Workflow Form",
  description: "Submit a receipt and recover its workflow status after refresh",
  supportedRuntimes: Catalog.allRuntimes,
  on: [Official.target("client-react")],
  dependencies: [browserGuide.dependency, receiptContracts, workflowServer],
  contributions: [
    Catalog.envExample("VITE_SERVER_URL", {
      group: "Client",
      value: "http://localhost:9000",
    }),
    pkg.workspace("@repo/domain"),
    browserClient,
    browserHistory,
    Catalog.copy(
      "templates/client-react-workflow-receipt/src/components/receipt-form.tsx",
      Catalog.targetPath("src/components/receipt-form.tsx"),
    ),
    Catalog.jsxSlot(Catalog.targetPath("src/app.tsx"), {
      slot: "components",
      from: "./components/receipt-form",
      name: "ReceiptForm",
    }),
  ],
});

const FoldkitReceipt = Catalog.module("client-foldkit-workflow-receipt", {
  title: "Receipt Workflow Form",
  description: "Submit and follow a receipt workflow using Foldkit commands",
  supportedRuntimes: Catalog.allRuntimes,
  on: [Official.target("client-foldkit")],
  dependencies: [browserGuide.dependency, receiptContracts, workflowServer],
  contributions: [
    Catalog.envExample("VITE_SERVER_URL", {
      group: "Client",
      value: "http://localhost:9000",
    }),
    pkg.workspace("@repo/domain"),
    browserClient,
    browserHistory,
    Catalog.copy(
      "templates/client-foldkit-workflow-receipt/src/features/receipt.ts",
      Catalog.targetPath("src/features/receipt.ts"),
    ),
    foldkitFeature.objectField({
      target: "Model",
      call: "S.Struct",
      field: "receipt",
      value: "Receipt.Model",
    }),
    foldkitFeature.callArgument({
      target: "Message",
      call: "S.Union",
      argument: "Receipt.GotMessage",
    }),
    foldkitFeature.objectField({
      target: "update",
      call: "M.tagsExhaustive",
      field: "GotReceiptMessage",
      value: `({ message }) => {
          const [receipt, commands] = Receipt.update(model.receipt, message);
          return {
            model: { ...model, receipt },
            commands: Command.mapMessages(commands, (message) => Receipt.GotMessage({ message })),
          };
        }`,
    }),
    foldkitFeature.callArgument({
      target: "init",
      call: "Init.compose",
      argument: `Init.child(Receipt, "receipt", Receipt.GotMessage)`,
    }),
    Catalog.typescript(foldkitMain, {
      from: "effect",
      named: ["Option"],
    }).callArgument({
      target: "subscriptions",
      call: "Subscription.aggregate",
      argument: `Subscription.lift(Receipt.subscriptions)<Model, Message>({
          read: (model) => Option.some(model.receipt),
          toParentMessage: (message) => Receipt.GotMessage({ message }),
        })`,
    }),
    foldkitFeature.callArgument({
      target: "view",
      call: "Views.compose",
      argument:
        "Receipt.view(model.receipt, (message) => Receipt.GotMessage({ message }), h)",
    }),
  ],
});

export const receiptApp = Effect.gen(function* () {
  yield* ApiGuide;
  yield* BrowserGuide;
  yield* ReceiptEffectApis;
  yield* ReceiptApi;
  yield* ReceiptDatabase;
  yield* ReceiptServer;
  yield* ReactReceipt;
  yield* FoldkitReceipt;
});
