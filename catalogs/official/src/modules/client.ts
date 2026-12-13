import { defineModules, envExample } from "@repo/authoring/Define";
import { templates } from "@repo/authoring/Template";
import { EFFECT_VERSION } from "../dependencies";
import { workspaceEffectApis } from "../workspaceEffectApis";
import { reactDevToolsGuide } from "../workspaceGuides";
import { browserChatSource } from "./browser-chat-telemetry";
import { browserPresenceSource } from "./browser-presence-telemetry";

const template = templates(new URL("../../templates/", import.meta.url));

const clientReactKind = "client-react";
const serverKind = "server";

const domainTarget = {
  kind: "package",
  name: "domain",
};

const todoEffectApis = workspaceEffectApis(
  "client-react-http-api-todos",
  "Todo List Effect APIs",
  ["effect/reactivity/AtomHttpApi", "effect/reactivity/Reactivity"],
);

export const clientModules = defineModules(import.meta.url, [
  reactDevToolsGuide.module,
  todoEffectApis.module,
  {
    id: "client-react-http-api",
    provides: ["client-http-api"],
    conflictsWith: ["client-react-http-api-worker"],
    supportedRuntimes: ["bun", "node", "deno"],
    title: "HTTP API Client",
    description: "REST API client with Effect Atom and typed HttpApiClient",
    supportedOn: [{ _tag: "kind", kind: clientReactKind }],
    dependencies: [
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-api-contracts",
      },
    ],
    implies: [
      {
        targetKind: serverKind,
        moduleId: "server-http-api",
      },
    ],
    contributions: [
      envExample("VITE_SERVER_URL", {
        group: "Client",
        value: "http://localhost:9000",
      }),
      envExample("VITE_HTTP_API_URL", {
        group: "Client",
        comment: "Defaults to VITE_SERVER_URL.",
      }),
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/lib/atom.ts",
        targetVariable: "RuntimeLayer",
        functionName: "Layer.mergeAll",
        argument: "FetchHttpClient.layer",
        import: {
          moduleSpecifier: "effect/http",
          namedImports: ["FetchHttpClient"],
        },
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/lib/atoms/hello-atom.ts",
        contents: template(
          "./client-react-http-api/src/lib/atoms/hello-atom.ts",
        ),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/components/rest-card.tsx",
        contents: template(
          "./client-react-http-api/src/components/rest-card.tsx",
        ),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "jsx-slot",
        path: "{{stack:targetPath}}/src/app.tsx",
        slotId: "components",
        content: "<RestCard />",
        import: {
          moduleSpecifier: "./components/rest-card",
          namedImports: ["RestCard"],
        },
      },
    ],
  },
  {
    id: "client-react-http-api-todos",
    conflictsWith: ["client-react-http-api-worker"],
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Todo List",
    description: "Persistent Todo CRUD card backed by the typed HTTP API",
    supportedOn: [{ _tag: "kind", kind: clientReactKind }],
    dependencies: [
      todoEffectApis.dependency,
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-todo-http-contracts",
      },
    ],
    implies: [
      {
        targetKind: serverKind,
        moduleId: "server-http-api-todos",
      },
    ],
    contributions: [
      envExample("VITE_SERVER_URL", {
        group: "Client",
        value: "http://localhost:9000",
      }),
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/lib/atoms/todo-atom.ts",
        contents: template(
          "./client-react-http-api-todos/src/lib/atoms/todo-atom.ts",
        ),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/components/todo-card.tsx",
        contents: template(
          "./client-react-http-api-todos/src/components/todo-card.tsx",
        ),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "jsx-slot",
        path: "{{stack:targetPath}}/src/app.tsx",
        slotId: "components",
        content: "<TodoCard />",
        import: {
          moduleSpecifier: "./components/todo-card",
          namedImports: ["TodoCard"],
        },
      },
    ],
    nextSteps: [
      "Todo app commands: see the Persistent Todo app example in the stack-effect README.",
    ],
  },
  {
    id: "client-react-http-rpc",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "HTTP RPC Streaming",
    description: "RPC streaming client with tick atom and UI",
    supportedOn: [{ _tag: "kind", kind: clientReactKind }],
    dependencies: [
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-rpc-contracts",
      },
    ],
    implies: [
      {
        targetKind: serverKind,
        moduleId: "server-http-rpc",
      },
    ],
    contributions: [
      envExample("VITE_SERVER_URL", {
        group: "Client",
        value: "http://localhost:9000",
      }),
      envExample("VITE_RPC_URL", {
        group: "Client",
        comment: "Defaults to VITE_SERVER_URL.",
      }),
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/lib/rpc-client.ts",
        contents: template("./client-react-http-rpc/src/lib/rpc-client.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/lib/atoms/tick-atom.ts",
        contents: template(
          "./client-react-http-rpc/src/lib/atoms/tick-atom.ts",
        ),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/components/rpc-card.tsx",
        contents: template(
          "./client-react-http-rpc/src/components/rpc-card.tsx",
        ),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "jsx-slot",
        path: "{{stack:targetPath}}/src/app.tsx",
        slotId: "components",
        content: "<RpcCard />",
        import: {
          moduleSpecifier: "./components/rpc-card",
          namedImports: ["RpcCard"],
        },
      },
    ],
  },
  {
    id: "client-react-chat",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "AI Chat",
    description: "AI chat UI with streaming, tool calls, and state machine",
    supportedOn: [{ _tag: "kind", kind: clientReactKind }],
    children: [
      { moduleId: "client-react-chat-telemetry", requirement: "optional" },
    ],
    dependencies: [
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-chat-contracts",
      },
    ],
    implies: [
      {
        targetKind: serverKind,
        moduleId: "server-chat-rpc",
      },
    ],
    contributions: [
      envExample("VITE_SERVER_URL", {
        group: "Client",
        value: "http://localhost:9000",
      }),
      envExample("VITE_RPC_URL", {
        group: "Client",
        comment: "Defaults to VITE_SERVER_URL.",
      }),
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/lib/chat-rpc-client.ts",
        contents: template("./client-react-chat/src/lib/chat-rpc-client.ts"),
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/lib/atom.ts",
        targetVariable: "RuntimeLayer",
        functionName: "Layer.mergeAll",
        argument: "ChatRpcClient.layer",
        import: {
          moduleSpecifier: "./chat-rpc-client",
          namedImports: ["ChatRpcClient"],
        },
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/lib/atom.ts",
        targetVariable: "RuntimeLayer",
        functionName: "Layer.mergeAll",
        argument: "ChatRpcClient.layer",
        import: {
          moduleSpecifier: "./chat-rpc-client",
          namedImports: ["ChatRpcClient"],
        },
      },
      { ...browserChatSource("client-react"), createOnly: true },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/components/chat-box.tsx",
        contents: template("./client-react-chat/src/components/chat-box.tsx"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@effect/platform-browser",
        value: EFFECT_VERSION,
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@shadcn/react",
        value: "^0.3.1",
      },
      {
        _tag: "jsx-slot",
        path: "{{stack:targetPath}}/src/app.tsx",
        slotId: "components",
        content: "<ChatBox />",
        import: {
          moduleSpecifier: "./components/chat-box",
          namedImports: ["ChatBox"],
        },
      },
    ],
    scripts: [
      {
        label: "Install shadcn chat UI components",
        command:
          "{{stack:#if runtime=deno}}deno run -A npm:shadcn@latest add message-scroller message bubble attachment marker --yes --overwrite{{stack:/if}}{{stack:#if runtime=bun}}bunx shadcn@latest add message-scroller message bubble attachment marker --yes --overwrite{{stack:/if}}{{stack:#if runtime=node}}bunx shadcn@latest add message-scroller message bubble attachment marker --yes --overwrite{{stack:/if}}",
      },
    ],
  },
  {
    id: "client-react-ws-presence",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "WebSocket Presence",
    description: "Real-time presence UI with WebSocket RPC",
    supportedOn: [{ _tag: "kind", kind: clientReactKind }],
    children: [
      {
        moduleId: "client-react-ws-presence-telemetry",
        requirement: "optional",
      },
    ],
    dependencies: [
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-ws-contracts",
      },
    ],
    implies: [
      {
        targetKind: serverKind,
        moduleId: "server-ws-presence",
      },
    ],
    contributions: [
      envExample("VITE_WS_URL", {
        group: "Client",
        value: "ws://localhost:9000/ws",
      }),
      { ...browserPresenceSource("client-react"), createOnly: true },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/components/presence-panel.tsx",
        contents: template(
          "./client-react-ws-presence/src/components/presence-panel.tsx",
        ),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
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
        content: `<PresencePanel className="h-full" />`,
        import: {
          moduleSpecifier: "./components/presence-panel",
          namedImports: ["PresencePanel"],
        },
      },
    ],
  },
  {
    id: "client-react-devtools",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Effect DevTools",
    description: "Optional Effect DevTools tracer layer for React atom runtime",
    supportedOn: [{ _tag: "kind", kind: clientReactKind }],
    dependencies: [reactDevToolsGuide.dependency],
    contributions: [
      envExample("VITE_ENABLE_DEVTOOLS", {
        group: "DevTools",
        value: "false",
      }),
      envExample("VITE_DEVTOOLS_URL", {
        group: "DevTools",
        value: "ws://localhost:34437",
      }),
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/lib/devtools.ts",
        contents: template("./client-react-devtools/src/lib/devtools.ts"),
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/lib/atom.ts",
        targetVariable: "RuntimeLayer",
        functionName: "Layer.mergeAll",
        argument: "DevToolsLayer",
        import: {
          moduleSpecifier: "./devtools",
          namedImports: ["DevToolsLayer"],
        },
      },
    ],
  },
]);
