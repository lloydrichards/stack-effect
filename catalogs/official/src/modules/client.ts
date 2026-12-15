import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { EFFECT_VERSION } from "../dependencies";
import * as Targets from "../targetRegistry";
import { workspaceEffectApis } from "../workspaceEffectApis";
import { reactDevToolsGuide } from "../workspaceGuides";
import { browserChatSource } from "./browser-chat-telemetry";
import { browserPresenceSource } from "./browser-presence-telemetry";
import * as Domain from "./domain";

const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

const domainTarget = Targets.Package.named("domain");

const todoEffectApis = workspaceEffectApis(
  "client-react-http-api-todos",
  "Todo List Effect APIs",
  ["effect/reactivity/AtomHttpApi", "effect/reactivity/Reactivity"],
);

export const reactHttpApi = {
  provides: ["client-http-api"],
  on: [Targets.React],
  dependencies: [
    Catalog.requiresModule(Domain.ApiContracts, {
      on: domainTarget,
    }),
  ],
  contributions: [
    Catalog.envExample("VITE_SERVER_URL", {
      group: "Client",
      value: "http://localhost:9000",
    }),
    Catalog.envExample("VITE_HTTP_API_URL", {
      group: "Client",
      comment: "Defaults to VITE_SERVER_URL.",
    }),
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/lib/atom.ts"),
      targetVariable: "RuntimeLayer",
      functionName: "Layer.mergeAll",
      argument: "FetchHttpClient.layer",
      import: {
        moduleSpecifier: "effect/http",
        namedImports: ["FetchHttpClient"],
      },
    },
    Catalog.copy(
      "templates/client-react-http-api/src/lib/atoms/hello-atom.ts",
      Catalog.targetPath("src/lib/atoms/hello-atom.ts"),
    ),
    Catalog.copy(
      "templates/client-react-http-api/src/components/rest-card.tsx",
      Catalog.targetPath("src/components/rest-card.tsx"),
    ),
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
    {
      _tag: "jsx-slot",
      path: Catalog.targetPath("src/app.tsx"),
      slotId: "components",
      content: "<RestCard />",
      import: {
        moduleSpecifier: "./components/rest-card",
        namedImports: ["RestCard"],
      },
    },
  ],
} as const;

const ReactDevToolsGuide = Catalog.module(
  reactDevToolsGuide.id,
  reactDevToolsGuide.options,
);

const TodoEffectApis = Catalog.module(
  todoEffectApis.id,
  todoEffectApis.options,
);

const HttpApi = Catalog.module("client-react-http-api", {
  ...reactHttpApi,
  conflictsWith: ["client-react-http-api-worker"],
  supportedRuntimes: ["bun", "node", "deno"],
  title: "HTTP API Client",
  description: "REST API client with Effect Atom and typed HttpApiClient",
  implies: [
    {
      targetKind: Targets.Server.kind,
      moduleId: "server-http-api",
    },
  ],
});

const HttpApiTodos = Catalog.module("client-react-http-api-todos", {
  conflictsWith: ["client-react-http-api-worker"],
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Todo List",
  description: "Persistent Todo CRUD card backed by the typed HTTP API",
  on: [Targets.React],
  dependencies: [
    todoEffectApis.dependency,
    Catalog.requiresModule(Domain.TodoHttpContracts, {
      on: domainTarget,
    }),
  ],
  implies: [
    {
      targetKind: Targets.Server.kind,
      moduleId: "server-http-api-todos",
    },
  ],
  contributions: [
    Catalog.envExample("VITE_SERVER_URL", {
      group: "Client",
      value: "http://localhost:9000",
    }),
    Catalog.copy(
      "templates/client-react-http-api-todos/src/lib/atoms/todo-atom.ts",
      Catalog.targetPath("src/lib/atoms/todo-atom.ts"),
    ),
    Catalog.copy(
      "templates/client-react-http-api-todos/src/components/todo-card.tsx",
      Catalog.targetPath("src/components/todo-card.tsx"),
    ),
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
    {
      _tag: "jsx-slot",
      path: Catalog.targetPath("src/app.tsx"),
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
});

const HttpRpc = Catalog.module("client-react-http-rpc", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "HTTP RPC Streaming",
  description: "RPC streaming client with tick atom and UI",
  on: [Targets.React],
  dependencies: [
    Catalog.requiresModule(Domain.RpcContracts, {
      on: domainTarget,
    }),
  ],
  implies: [
    {
      targetKind: Targets.Server.kind,
      moduleId: "server-http-rpc",
    },
  ],
  contributions: [
    Catalog.envExample("VITE_SERVER_URL", {
      group: "Client",
      value: "http://localhost:9000",
    }),
    Catalog.envExample("VITE_RPC_URL", {
      group: "Client",
      comment: "Defaults to VITE_SERVER_URL.",
    }),
    Catalog.copy(
      "templates/client-react-http-rpc/src/lib/rpc-client.ts",
      Catalog.targetPath("src/lib/rpc-client.ts"),
    ),
    Catalog.copy(
      "templates/client-react-http-rpc/src/lib/atoms/tick-atom.ts",
      Catalog.targetPath("src/lib/atoms/tick-atom.ts"),
    ),
    Catalog.copy(
      "templates/client-react-http-rpc/src/components/rpc-card.tsx",
      Catalog.targetPath("src/components/rpc-card.tsx"),
    ),
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
    {
      _tag: "jsx-slot",
      path: Catalog.targetPath("src/app.tsx"),
      slotId: "components",
      content: "<RpcCard />",
      import: {
        moduleSpecifier: "./components/rpc-card",
        namedImports: ["RpcCard"],
      },
    },
  ],
});

const Chat = Catalog.module("client-react-chat", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "AI Chat",
  description: "AI chat UI with streaming, tool calls, and state machine",
  on: [Targets.React],
  children: [
    {
      moduleId: "client-react-chat-telemetry",
      requirement: "optional",
    },
  ],
  dependencies: [
    Catalog.requiresModule(Domain.ChatContracts, {
      on: domainTarget,
    }),
  ],
  implies: [
    {
      targetKind: Targets.Server.kind,
      moduleId: "server-chat-rpc",
    },
  ],
  contributions: [
    Catalog.envExample("VITE_SERVER_URL", {
      group: "Client",
      value: "http://localhost:9000",
    }),
    Catalog.envExample("VITE_RPC_URL", {
      group: "Client",
      comment: "Defaults to VITE_SERVER_URL.",
    }),
    Catalog.copy(
      "templates/client-react-chat/src/lib/chat-rpc-client.ts",
      Catalog.targetPath("src/lib/chat-rpc-client.ts"),
    ),
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/lib/atom.ts"),
      targetVariable: "RuntimeLayer",
      functionName: "Layer.mergeAll",
      argument: "ChatRpcClient.layer",
      import: {
        moduleSpecifier: "./chat-rpc-client",
        namedImports: ["ChatRpcClient"],
      },
    },
    browserChatSource("client-react", {
      createOnly: true,
    }),
    Catalog.copy(
      "templates/client-react-chat/src/components/chat-box.tsx",
      Catalog.targetPath("src/components/chat-box.tsx"),
    ),
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
    pkg.dependency("@effect/platform-browser", EFFECT_VERSION),
    pkg.dependency("@shadcn/react", "^0.3.1"),
    {
      _tag: "jsx-slot",
      path: Catalog.targetPath("src/app.tsx"),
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
});

const WsPresence = Catalog.module("client-react-ws-presence", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "WebSocket Presence",
  description: "Real-time presence UI with WebSocket RPC",
  on: [Targets.React],
  children: [
    {
      moduleId: "client-react-ws-presence-telemetry",
      requirement: "optional",
    },
  ],
  dependencies: [
    Catalog.requiresModule(Domain.WsContracts, {
      on: domainTarget,
    }),
  ],
  implies: [
    {
      targetKind: Targets.Server.kind,
      moduleId: "server-ws-presence",
    },
  ],
  contributions: [
    Catalog.envExample("VITE_WS_URL", {
      group: "Client",
      value: "ws://localhost:9000/ws",
    }),
    browserPresenceSource("client-react", {
      createOnly: true,
    }),
    Catalog.copy(
      "templates/client-react-ws-presence/src/components/presence-panel.tsx",
      Catalog.targetPath("src/components/presence-panel.tsx"),
    ),
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
    pkg.dependency("@effect/platform-browser", EFFECT_VERSION),
    {
      _tag: "jsx-slot",
      path: Catalog.targetPath("src/app.tsx"),
      slotId: "components",
      content: `<PresencePanel className="h-full" />`,
      import: {
        moduleSpecifier: "./components/presence-panel",
        namedImports: ["PresencePanel"],
      },
    },
  ],
});

const Devtools = Catalog.module("client-react-devtools", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Effect DevTools",
  description: "Optional Effect DevTools tracer layer for React atom runtime",
  on: [Targets.React],
  dependencies: [reactDevToolsGuide.dependency],
  contributions: [
    Catalog.envExample("VITE_ENABLE_DEVTOOLS", {
      group: "DevTools",
      value: "false",
    }),
    Catalog.envExample("VITE_DEVTOOLS_URL", {
      group: "DevTools",
      value: "ws://localhost:34437",
    }),
    Catalog.copy(
      "templates/client-react-devtools/src/lib/devtools.ts",
      Catalog.targetPath("src/lib/devtools.ts"),
    ),
    Catalog.mergeLayer(Catalog.targetPath("src/lib/atom.ts"), {
      into: "RuntimeLayer",
      from: "./devtools",
      name: "DevToolsLayer",
    }),
  ],
});

export const clientModules = Effect.gen(function* () {
  yield* ReactDevToolsGuide;
  yield* TodoEffectApis;
  yield* HttpApi;
  yield* HttpApiTodos;
  yield* HttpRpc;
  yield* Chat;
  yield* WsPresence;
  yield* Devtools;
});
