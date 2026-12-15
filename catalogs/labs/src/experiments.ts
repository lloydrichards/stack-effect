import { EFFECT_VERSION } from "@repo/catalog-official/dependencies";
import { workspaceEffectApis } from "@repo/catalog-official/workspace-effect-apis";
import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { Library } from "./library";

const Official = Catalog.external("official");
const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

const taskPlanEffectApis = workspaceEffectApis(
  "package-task-plan",
  "Task Planner Effect APIs",
  ["effect/Graph"],
  Official.target("workspace"),
);

const TaskPlanEffectApis = Catalog.module(
  taskPlanEffectApis.id,
  taskPlanEffectApis.options,
);

const ManagedChatRuntime = Catalog.module("server-chat-runtime-managed", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Managed Chat Runtime",
  description: "In-memory managed chat send, watch, and interrupt runtime",
  on: [Official.target("server")],
  dependencies: [
    Catalog.requiresModule(Official.module("domain-chat-managed-contracts"), {
      on: Official.target("package").named("domain"),
    }),
    Catalog.requiresModule(Official.module("server-chat-rpc")),
  ],
  contributions: [
    Catalog.copy(
      "templates/server-chat-runtime-managed/src/Rpc/ChatManaged.ts",
      Catalog.targetPath("src/rpc/ChatManaged.ts"),
    ),
    Catalog.copy(
      "templates/server-chat-runtime-managed/src/runtime/ChatManagedRuntime.ts",
      Catalog.targetPath("src/runtime/ChatManagedRuntime.ts"),
    ),
    Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
      into: "AllRouters",
      from: "./rpc/ChatManaged",
      name: "ChatManagedRpcRoutes",
    }),
  ],
});

const WebWorker = Catalog.module("client-react-web-worker", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Web Worker RPC",
  description:
    "Browser Worker RPC with Effect Schema, Stream, Schedule, and Atom RPC",
  on: [Official.target("client-react")],
  contributions: [
    Catalog.copy(
      "templates/client-react-web-worker/src/workers/import-validation/domain.ts",
      Catalog.targetPath("src/workers/import-validation/domain.ts"),
    ),
    Catalog.copy(
      "templates/client-react-web-worker/src/workers/import-validation/import-validation.worker.ts",
      Catalog.targetPath(
        "src/workers/import-validation/import-validation.worker.ts",
      ),
    ),
    Catalog.copy(
      "templates/client-react-web-worker/src/lib/import-validation-worker.ts",
      Catalog.targetPath("src/lib/import-validation-worker.ts"),
    ),
    Catalog.copy(
      "templates/client-react-web-worker/src/components/import-validation-card.tsx",
      Catalog.targetPath("src/components/import-validation-card.tsx"),
    ),
    pkg.dependency("@effect/platform-browser", EFFECT_VERSION),
    {
      _tag: "jsx-slot",
      path: Catalog.targetPath("src/app.tsx"),
      slotId: "components",
      content: "<ImportValidationCard />",
      import: {
        moduleSpecifier: "./components/import-validation-card",
        namedImports: ["ImportValidationCard"],
      },
    },
  ],
});

const ai = Official.target("package-ai").named("ai");

const WebFetchToolkit = Catalog.module("package-ai-toolkit-webfetch", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Web Fetch Toolkit",
  description:
    "URL content retrieval with HTML stripping for retrieval-augmented workflows",
  on: [ai],
  dependencies: [
    Catalog.requiresModule(Official.module("package-ai-chat-service"), {
      on: ai,
    }),
  ],
  contributions: [
    Catalog.copy(
      "templates/package-ai-toolkit-webfetch/src/toolkits/WebFetchToolkit.ts",
      Catalog.targetPath("src/toolkits/WebFetchToolkit.ts"),
    ),
    pkg.export("./WebFetchToolkit", "./src/toolkits/WebFetchToolkit.ts"),
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/services/AiChatService.ts"),
      targetVariable: "ChatToolkit",
      functionName: "Toolkit.merge",
      argument: "WebFetchToolkit",
      import: {
        moduleSpecifier: "../toolkits/WebFetchToolkit",
        namedImports: ["WebFetchToolkit"],
      },
    },
    Catalog.mergeLayer(Catalog.targetPath("src/services/AiChatService.ts"), {
      into: "ChatToolkitHandlers",
      from: "../toolkits/WebFetchToolkit",
      name: "WebFetchToolkitHandlers",
    }),
  ],
});

const TaskPlan = Catalog.module("package-task-plan", {
  title: "Graph Task Planner",
  description:
    "Order tasks by prerequisite and report missing prerequisites or cycles",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [Library],
  dependencies: [taskPlanEffectApis.dependency],
  contributions: [
    Catalog.copy(
      "templates/package-task-plan/src/TaskPlan.ts",
      Catalog.targetPath("src/TaskPlan.ts"),
    ),
    Catalog.copy(
      "templates/package-task-plan/scratchpad.ts",
      Catalog.targetPath("scratchpad.ts"),
    ),
    pkg.export(
      "./TaskPlan",
      "{{stack:#if module=package-library-publish}}./dist/TaskPlan.js{{stack:/if}}{{stack:#if noModule=package-library-publish}}./src/TaskPlan.ts{{stack:/if}}",
    ),
    pkg.script(
      "scratch",
      "{{stack:#if runtime=bun}}bun scratchpad.ts{{stack:/if}}{{stack:#if runtime=node}}node scratchpad.ts{{stack:/if}}{{stack:#if runtime=deno}}deno run scratchpad.ts{{stack:/if}}",
    ),
  ],
  nextSteps: [
    "Task Planner: From `{{stack:targetPath}}`, run `{{stack:#if runtime=deno}}deno task{{stack:/if}}{{stack:#if runtime=bun}}{{stack:packageManager}} run{{stack:/if}}{{stack:#if runtime=node}}{{stack:packageManager}} run{{stack:/if}} scratch` to see the task order.",
  ],
});

export const experiments = Effect.gen(function* () {
  yield* TaskPlanEffectApis;
  yield* ManagedChatRuntime;
  yield* WebWorker;
  yield* WebFetchToolkit;
  yield* TaskPlan;
});
