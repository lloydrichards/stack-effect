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
const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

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

const workspaceDependency = (name: string) =>
  pkg.dependency(name, Catalog.workspaceDependency);

const browserClient = Catalog.copy(
  "templates/workflow-receipt-client/src/lib/receipt-client.ts",
  Catalog.targetPath("src/lib/receipt-client.ts"),
);

const browserHistory = Catalog.copy(
  "templates/workflow-receipt-client/src/lib/receipt-history.ts",
  Catalog.targetPath("src/lib/receipt-history.ts"),
);

const foldkitImport = {
  moduleSpecifier: "./features/receipt",
  namespaceImport: "Receipt",
};

const foldkitMain = Catalog.targetPath("src/main.ts");

const receiptEffectApis = workspaceEffectApis(
  "server-workflow-receipt",
  "Receipt Endpoint Effect APIs",
  ["effect/crypto/Digest", "effect/workflow/WorkflowEngine"],
  Official.target("workspace"),
);

const ApiGuide = Catalog.module(apiGuide.id, apiGuide.options);

const BrowserGuide = Catalog.module(browserGuide.id, browserGuide.options);

const ReceiptEffectApis = Catalog.module(
  receiptEffectApis.id,
  receiptEffectApis.options,
);

const ReceiptDatabase = Catalog.module("package-db-receipt-workflow", {
  title: "Receipt Workflow Database",
  description: "SQL storage configuration for the receipt workflow",
  visibility: "internal",
  supportedRuntimes: ["bun", "node", "deno"],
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
  supportedRuntimes: ["bun", "node", "deno"],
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
    Catalog.copy(
      "templates/server-workflow-receipt/src/api/Receipt.ts",
      Catalog.targetPath("src/api/Receipt.ts"),
    ),
    Catalog.copy(
      "templates/server-workflow-receipt/src/workflows/ReceiptRuntime.ts",
      Catalog.targetPath("src/workflows/ReceiptRuntime.ts"),
    ),
    ...["@repo/workflow", "@repo/db"].map(workspaceDependency),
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
  supportedRuntimes: ["bun", "node", "deno"],
  on: [Official.target("client-react")],
  dependencies: [browserGuide.dependency, receiptContracts, workflowServer],
  contributions: [
    Catalog.envExample("VITE_SERVER_URL", {
      group: "Client",
      value: "http://localhost:9000",
    }),
    workspaceDependency("@repo/domain"),
    browserClient,
    browserHistory,
    Catalog.copy(
      "templates/client-react-workflow-receipt/src/components/receipt-form.tsx",
      Catalog.targetPath("src/components/receipt-form.tsx"),
    ),
    {
      _tag: "jsx-slot",
      path: Catalog.targetPath("src/app.tsx"),
      slotId: "components",
      content: "<ReceiptForm />",
      import: {
        moduleSpecifier: "./components/receipt-form",
        namedImports: ["ReceiptForm"],
      },
    },
  ],
});

const FoldkitReceipt = Catalog.module("client-foldkit-workflow-receipt", {
  title: "Receipt Workflow Form",
  description: "Submit and follow a receipt workflow using Foldkit commands",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [Official.target("client-foldkit")],
  dependencies: [browserGuide.dependency, receiptContracts, workflowServer],
  contributions: [
    Catalog.envExample("VITE_SERVER_URL", {
      group: "Client",
      value: "http://localhost:9000",
    }),
    workspaceDependency("@repo/domain"),
    browserClient,
    browserHistory,
    Catalog.copy(
      "templates/client-foldkit-workflow-receipt/src/features/receipt.ts",
      Catalog.targetPath("src/features/receipt.ts"),
    ),
    {
      _tag: "ts-object-field",
      path: foldkitMain,
      targetVariable: "Model",
      functionName: "S.Struct",
      field: "receipt",
      value: "Receipt.Model",
      import: foldkitImport,
    },
    {
      _tag: "ts-call-arg",
      path: foldkitMain,
      targetVariable: "Message",
      functionName: "S.Union",
      argument: "Receipt.GotMessage",
      import: foldkitImport,
    },
    {
      _tag: "ts-object-field",
      path: foldkitMain,
      targetVariable: "update",
      functionName: "M.tagsExhaustive",
      field: "GotReceiptMessage",
      value: `({ message }) => {
          const [receipt, commands] = Receipt.update(model.receipt, message);
          return {
            model: { ...model, receipt },
            commands: Command.mapMessages(commands, (message) => Receipt.GotMessage({ message })),
          };
        }`,
      import: foldkitImport,
    },
    {
      _tag: "ts-call-arg",
      path: foldkitMain,
      targetVariable: "init",
      functionName: "Init.compose",
      argument: `Init.child(Receipt, "receipt", Receipt.GotMessage)`,
      import: foldkitImport,
    },
    {
      _tag: "ts-call-arg",
      path: foldkitMain,
      targetVariable: "subscriptions",
      functionName: "Subscription.aggregate",
      argument: `Subscription.lift(Receipt.subscriptions)<Model, Message>({
          read: (model) => Option.some(model.receipt),
          toParentMessage: (message) => Receipt.GotMessage({ message }),
        })`,
      import: {
        moduleSpecifier: "effect",
        namedImports: ["Option"],
      },
    },
    {
      _tag: "ts-call-arg",
      path: foldkitMain,
      targetVariable: "view",
      functionName: "Views.compose",
      argument:
        "Receipt.view(model.receipt, (message) => Receipt.GotMessage({ message }), h)",
      import: foldkitImport,
    },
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
