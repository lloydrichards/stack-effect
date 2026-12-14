import { EFFECT_VERSION } from "@repo/catalog-official/dependencies";
import { workspaceEffectApis } from "@repo/catalog-official/workspace-effect-apis";
import { defineModules } from "@stack-effect/author/Define";
import { templates } from "@stack-effect/author/Template";

const template = templates(new URL("../templates/", import.meta.url));

const taskPlanEffectApis = workspaceEffectApis(
  "package-task-plan",
  "Task Planner Effect APIs",
  ["effect/Graph"],
);

export const experiments = defineModules(import.meta.url, [
  taskPlanEffectApis.module,
  {
    id: "server-chat-runtime-managed",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Managed Chat Runtime",
    description: "In-memory managed chat send, watch, and interrupt runtime",
    supportedOn: [{ _tag: "kind", kind: "server" }],
    dependencies: [
      {
        _tag: "required-module",
        target: { kind: "package", name: "domain" },
        moduleId: "domain-chat-managed-contracts",
      },
      {
        _tag: "required-module",
        target: "self",
        moduleId: "server-chat-rpc",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/rpc/ChatManaged.ts",
        contents: template(
          "./server-chat-runtime-managed/src/Rpc/ChatManaged.ts",
        ),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/runtime/ChatManagedRuntime.ts",
        contents: template(
          "./server-chat-runtime-managed/src/runtime/ChatManagedRuntime.ts",
        ),
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "AllRouters",
        functionName: "Layer.mergeAll",
        argument: "ChatManagedRpcRoutes",
        import: {
          moduleSpecifier: "./rpc/ChatManaged",
          namedImports: ["ChatManagedRpcRoutes"],
        },
      },
    ],
  },
  {
    id: "client-react-web-worker",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Web Worker RPC",
    description:
      "Browser Worker RPC with Effect Schema, Stream, Schedule, and Atom RPC",
    supportedOn: [{ _tag: "kind", kind: "client-react" }],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/workers/import-validation/domain.ts",
        contents: template(
          "./client-react-web-worker/src/workers/import-validation/domain.ts",
        ),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/workers/import-validation/import-validation.worker.ts",
        contents: template(
          "./client-react-web-worker/src/workers/import-validation/import-validation.worker.ts",
        ),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/lib/import-validation-worker.ts",
        contents: template(
          "./client-react-web-worker/src/lib/import-validation-worker.ts",
        ),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/components/import-validation-card.tsx",
        contents: template(
          "./client-react-web-worker/src/components/import-validation-card.tsx",
        ),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@effect/platform-browser",
        value: EFFECT_VERSION,
      },
      {
        _tag: "jsx-slot",
        path: "{{stack:targetPath}}/src/app.tsx",
        slotId: "components",
        content: "<ImportValidationCard />",
        import: {
          moduleSpecifier: "./components/import-validation-card",
          namedImports: ["ImportValidationCard"],
        },
      },
    ],
  },
  {
    id: "package-ai-toolkit-webfetch",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Web Fetch Toolkit",
    description:
      "URL content retrieval with HTML stripping for retrieval-augmented workflows",
    supportedOn: [
      {
        _tag: "identity",
        identity: {
          kind: "package-ai",
          name: "ai",
        },
      },
    ],
    dependencies: [
      {
        _tag: "required-module",
        target: { kind: "package-ai", name: "ai" },
        moduleId: "package-ai-chat-service",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/toolkits/WebFetchToolkit.ts",
        contents: template(
          "./package-ai-toolkit-webfetch/src/toolkits/WebFetchToolkit.ts",
        ),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./WebFetchToolkit",
        value: "./src/toolkits/WebFetchToolkit.ts",
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/services/AiChatService.ts",
        targetVariable: "ChatToolkit",
        functionName: "Toolkit.merge",
        argument: "WebFetchToolkit",
        import: {
          moduleSpecifier: "../toolkits/WebFetchToolkit",
          namedImports: ["WebFetchToolkit"],
        },
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/services/AiChatService.ts",
        targetVariable: "ChatToolkitHandlers",
        functionName: "Layer.mergeAll",
        argument: "WebFetchToolkitHandlers",
        import: {
          moduleSpecifier: "../toolkits/WebFetchToolkit",
          namedImports: ["WebFetchToolkitHandlers"],
        },
      },
    ],
  },
  {
    id: "package-task-plan",
    title: "Graph Task Planner",
    description:
      "Order tasks by prerequisite and report missing prerequisites or cycles",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "kind", kind: "package-library" }],
    dependencies: [taskPlanEffectApis.dependency],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/TaskPlan.ts",
        contents: template("./package-task-plan/src/TaskPlan.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/scratchpad.ts",
        contents: template("./package-task-plan/scratchpad.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./TaskPlan",
        value:
          "{{stack:#if module=package-library-publish}}./dist/TaskPlan.js{{stack:/if}}{{stack:#if noModule=package-library-publish}}./src/TaskPlan.ts{{stack:/if}}",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "scratch",
        value:
          "{{stack:#if runtime=bun}}bun scratchpad.ts{{stack:/if}}{{stack:#if runtime=node}}node scratchpad.ts{{stack:/if}}{{stack:#if runtime=deno}}deno run scratchpad.ts{{stack:/if}}",
      },
    ],
    nextSteps: [
      "Task Planner: From `{{stack:targetPath}}`, run `{{stack:#if runtime=deno}}deno task{{stack:/if}}{{stack:#if runtime=bun}}{{stack:packageManager}} run{{stack:/if}}{{stack:#if runtime=node}}{{stack:packageManager}} run{{stack:/if}} scratch` to see the task order.",
    ],
  },
]);
