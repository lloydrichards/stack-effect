import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import * as Targets from "../targetRegistry";
import { workspaceEffectApis } from "../workspaceEffectApis";
import { devToolsGuide } from "../workspaceGuides";
import { chatMcpChildren } from "./chat-mcp";
import * as Domain from "./domain";
import * as Packages from "./packages";

const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

const domainTarget = Targets.Package.named("domain");

const aiTarget = Targets.AiPackage.named("ai");

const presenceTarget = Targets.Package.named("presence");

const dbTarget = Targets.DatabasePackage.named("db");

// Modules that serve HTTP API groups append them here, so the OpenAPI document
// and the docs page cover them in either install order.
const documentedApiSeam = {
  path: Catalog.targetPath("src/api/DocumentedApi.ts"),
  targetVariable: "DocumentedApi",
  functionName: "ServerApi.add",
} as const;

export const httpApiEffectApis = workspaceEffectApis(
  "server-http-api",
  "HTTP Endpoints Effect APIs",
  [
    "effect/http/HttpMiddleware",
    "effect/http/HttpServerRequest",
    "effect/http/HttpServerResponse",
    "effect/persistence/RateLimiter",
  ],
);

const openApiEffectApis = workspaceEffectApis(
  "server-http-api-openapi",
  "OpenAPI Effect APIs",
  ["effect/http-api/OpenApi", "effect/http/HttpServerResponse"],
);

const httpDocsEffectApis = workspaceEffectApis(
  "server-http-api-docs",
  "Scalar Effect APIs",
  ["effect/http-api/HttpApiScalar"],
);

const rpcMetricsEffectApis = workspaceEffectApis(
  "server-http-rpc-metrics",
  "HTTP RPC Metrics Effect APIs",
  ["effect/rpc/RpcMiddleware#Service"],
);

const database = Catalog.requiresModule(Packages.DbTodoRepository, {
  on: dbTarget,
  role: "database",
});

const DevToolsGuide = Catalog.module(devToolsGuide.id, devToolsGuide.options);

const HttpApiEffectApis = Catalog.module(httpApiEffectApis.id, {
  ...httpApiEffectApis.options,
  contributions: [
    ...httpApiEffectApis.options.contributions,
    {
      _tag: "tsconfig-effect-unstable-apis",
      path: Catalog.targetPath("packages/config-typescript/base.json"),
      when: "telemetryMetrics",
      modules: [
        "effect/http/HttpMethod#isHttpMethod",
        "effect/http/HttpServerError#causeResponseStripped",
      ],
    },
  ],
});

const OpenApiEffectApis = Catalog.module(
  openApiEffectApis.id,
  openApiEffectApis.options,
);

const HttpDocsEffectApis = Catalog.module(
  httpDocsEffectApis.id,
  httpDocsEffectApis.options,
);

const RpcMetricsEffectApis = Catalog.module(rpcMetricsEffectApis.id, {
  ...rpcMetricsEffectApis.options,
  contributions: Catalog.when(
    Catalog.User.telemetry.metrics,
    rpcMetricsEffectApis.options.contributions,
  ),
});

const SqliteDevPermission = Catalog.module("server-sqlite-dev-permission", {
  title: "SQLite FFI Permission (Deno)",
  description: "Enable SQLite FFI access in generated Deno server scripts",
  visibility: "internal",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [Targets.Server],
});

const HttpApi = Catalog.module("server-http-api", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "HTTP API Endpoints",
  description: "REST API endpoints with Effect HTTP",
  on: [Targets.Server],
  dependencies: [
    httpApiEffectApis.dependency,
    Catalog.requiresModule(Domain.ApiContracts, {
      on: domainTarget,
    }),
  ],
  contributions: [
    Catalog.envExample("HELLO_RATE_LIMIT", {
      group: "Server",
      comment: "Requests per minute for GET /hello. Zero disables the limit.",
      value: "0",
    }),
    Catalog.copy(
      "templates/server-http-api/src/Api/Health.ts",
      Catalog.targetPath("src/api/Health.ts"),
    ),
    Catalog.copy(
      "templates/server-http-api/src/Api/Hello.ts",
      Catalog.targetPath("src/api/Hello.ts"),
    ),
    Catalog.copy(
      "templates/server-http-api/src/Api/HelloRateLimit.ts",
      Catalog.targetPath("src/api/HelloRateLimit.ts"),
    ),
    Catalog.copy(
      "templates/server-http-api/src/Api/DocumentedApi.ts",
      Catalog.targetPath("src/api/DocumentedApi.ts"),
    ),
    // Composing into its own seed keeps the groups other modules appended
    // when a later add plans this module again, instead of rewriting them.
    {
      _tag: "ts-call-arg",
      ...documentedApiSeam,
      argument: "HelloGroup",
      import: {
        moduleSpecifier: "@repo/domain/Api",
        namedImports: ["HelloGroup"],
      },
    },
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
  ],
  nextSteps: [
    "To limit GET /hello, set HELLO_RATE_LIMIT to the requests per minute allowed per server process. The default is 0, which disables the limit.",
  ],
});

const HttpApiOpenapi = Catalog.module("server-http-api-openapi", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "OpenAPI Document",
  description:
    "Serve the OpenAPI document for the server's typed HTTP APIs at /openapi.json",
  on: [Targets.Server],
  dependencies: [openApiEffectApis.dependency, Catalog.requiresModule(HttpApi)],
  contributions: [
    Catalog.copy(
      "templates/server-http-api-openapi/src/Api/OpenApi.ts",
      Catalog.targetPath("src/api/OpenApi.ts"),
    ),
    Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
      into: "AllRouters",
      from: "./api/OpenApi",
      name: "OpenApiRoutes",
    }),
  ],
  nextSteps: [
    "Request /openapi.json for the OpenAPI document. Add any groups you serve to src/api/DocumentedApi.ts. Modules such as the Todo HTTP API register their own groups there.",
  ],
});

const HttpApiDocs = Catalog.module("server-http-api-docs", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Scalar API Reference",
  description:
    "Interactive Scalar API reference for the server's typed HTTP APIs at /docs",
  on: [Targets.Server],
  dependencies: [
    httpDocsEffectApis.dependency,
    Catalog.requiresModule(HttpApi),
  ],
  contributions: [
    Catalog.copy(
      "templates/server-http-api-docs/src/Api/Docs.ts",
      Catalog.targetPath("src/api/Docs.ts"),
    ),
    Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
      into: "AllRouters",
      from: "./api/Docs",
      name: "ApiDocsRoutes",
    }),
  ],
  nextSteps: [
    "Open /docs on the server for the Scalar API reference of the groups in src/api/DocumentedApi.ts. It uses Effect's bundled Scalar build without Scalar's hosted fonts, so it loads without network access.",
  ],
});

const HttpRpc = Catalog.module("server-http-rpc", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "HTTP RPC Streaming Handler",
  description: "RPC streaming server with tick handler",
  on: [Targets.Server],
  dependencies: [
    rpcMetricsEffectApis.dependency,
    Catalog.requiresModule(Domain.RpcContracts, {
      on: domainTarget,
    }),
  ],
  contributions: [
    Catalog.copy(
      "templates/server-http-rpc/src/Rpc/Event.ts",
      Catalog.targetPath("src/rpc/Event.ts"),
    ),
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
    Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
      into: "AllRouters",
      from: "./rpc/Event",
      name: "EventRpcRoutes",
    }),
  ],
});

const TodoPersistence = Catalog.module("server-todo-persistence", {
  title: "Todo Persistence",
  description:
    "Loads the Todo repository and migrations from the selected database package",
  visibility: "internal",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [Targets.Server],
  dependencies: [database],
  contributions: [
    ...[
      Catalog.envExample("DATABASE_FILE", {
        group: "Database",
      }),
      Catalog.envExample("MIGRATIONS_DIRECTORY", {
        group: "Database",
        comment: "Absolute path to the SQLite migrations directory.",
      }),
    ].map((entry) => ({
      ...entry,
      whenDependency: {
        role: "database",
        moduleId: "package-db-sqlite",
      },
    })),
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
      whenDependency: {
        role: "database",
        moduleId: "package-db-postgres",
      },
    })),
    pkg.dependency(database.packageName, Catalog.workspaceDependency),
    Catalog.copy(
      "templates/server-todo-repository/src/Services/TodoRepository.ts",
      Catalog.targetPath("src/services/TodoRepository.ts"),
    ),
    Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
      into: "RouterDependencies",
      from: "./services/TodoRepository",
      name: "TodoRepositoryLayer",
    }),
  ],
});

const HttpApiTodos = Catalog.module("server-http-api-todos", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Todo Endpoints (HTTP API)",
  description: "Persistent Todo CRUD endpoints over Effect HTTP API",
  on: [Targets.Server],
  dependencies: [
    Catalog.requiresModule(HttpApi),
    Catalog.requiresModule(Domain.TodoHttpContracts, {
      on: domainTarget,
    }),
    Catalog.requiresModule(TodoPersistence),
  ],
  contributions: [
    Catalog.copy(
      "templates/server-http-api-todos/src/Api/Todo.ts",
      Catalog.targetPath("src/api/Todo.ts"),
    ),
    {
      _tag: "ts-call-arg",
      ...documentedApiSeam,
      argument: "TodoGroup",
      import: {
        moduleSpecifier: "@repo/domain/TodoApi",
        namedImports: ["TodoGroup"],
      },
    },
    Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
      into: "AllRouters",
      from: "./api/Todo",
      name: "TodoRoutes",
    }),
  ],
});

const HttpRpcTodos = Catalog.module("server-http-rpc-todos", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Todo Operations (HTTP RPC)",
  description: "Persistent Todo CRUD operations on the shared HTTP RPC route",
  on: [Targets.Server],
  dependencies: [
    Catalog.requiresModule(HttpRpc),
    Catalog.requiresModule(Domain.TodoRpcContracts, {
      on: domainTarget,
    }),
    Catalog.requiresModule(TodoPersistence),
  ],
  contributions: [
    Catalog.copy(
      "templates/server-http-rpc-todos/src/Rpc/Todo.ts",
      Catalog.targetPath("src/rpc/Todo.ts"),
    ),
    Catalog.mergeLayer(Catalog.targetPath("src/rpc/Event.ts"), {
      into: "RpcHandlers",
      from: "./Todo",
      name: "TodoRpcHandlers",
    }),
  ],
});

const ChatRpc = Catalog.module("server-chat-rpc", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "AI Chat Handler",
  description: "AI chat RPC handler with tool support",
  on: [Targets.Server],
  dependencies: [
    Catalog.requiresModule(Domain.ChatContracts, {
      on: domainTarget,
    }),
    Catalog.requiresModule(Packages.AiChatService, {
      on: aiTarget,
    }),
  ],
  children: chatMcpChildren("server"),
  contributions: [
    Catalog.envExample("ANTHROPIC_API_KEY", {
      group: "AI chat",
      value: "<SECRET-KEY>",
    }),
    Catalog.copy(
      "templates/server-chat-rpc/src/Rpc/Chat.ts",
      Catalog.targetPath("src/rpc/Chat.ts"),
    ),
    Catalog.copy(
      "templates/server-chat-rpc/src/runtime/ChatSessions.ts",
      Catalog.targetPath("src/runtime/ChatSessions.ts"),
    ),
    Catalog.copy(
      "templates/server-chat-rpc/src/runtime/ChatRuntime.ts",
      Catalog.targetPath("src/runtime/ChatRuntime.ts"),
    ),
    pkg.dependency("@repo/ai", Catalog.workspaceDependency),
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
    Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
      into: "AllRouters",
      from: "./rpc/Chat",
      name: "ChatRpcRoutes",
    }),
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/index.ts"),
      targetVariable: "RouterDependencies",
      functionName: "Layer.mergeAll",
      argument: "ChatSessions.layer",
      import: {
        moduleSpecifier: "./runtime/ChatSessions",
        namedImports: ["ChatSessions"],
      },
    },
  ],
  nextSteps: [
    "Chat Server: Set `ANTHROPIC_API_KEY` in the `{{stack:targetPath}}` runtime environment before using chat RPCs.",
  ],
});

const WsPresence = Catalog.module("server-ws-presence", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "WebSocket Presence Handler",
  description: "Real-time presence tracking over WebSocket RPC",
  on: [Targets.Server],
  dependencies: [
    Catalog.requiresModule(Domain.WsContracts, {
      on: domainTarget,
    }),
    Catalog.requiresModule(Packages.PresenceService, {
      on: presenceTarget,
    }),
  ],
  contributions: [
    Catalog.copy(
      "templates/server-ws-presence/src/Rpc/Presence.ts",
      Catalog.targetPath("src/rpc/Presence.ts"),
    ),
    pkg.dependency("@repo/presence", Catalog.workspaceDependency),
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
    Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
      into: "AllRouters",
      from: "./rpc/Presence",
      name: "PresenceRpcRoutes",
    }),
  ],
});

const Devtools = Catalog.module("server-devtools", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Effect DevTools",
  description: "Optional Effect DevTools tracer layer for server apps",
  on: [Targets.Server],
  dependencies: [devToolsGuide.dependency],
  contributions: [
    Catalog.envExample("DEVTOOLS", {
      group: "DevTools",
      value: "false",
    }),
    Catalog.envExample("DEVTOOLS_URL", {
      group: "DevTools",
      value: "ws://localhost:34437",
    }),
    Catalog.copy(
      "templates/server-devtools/src/observability/DevTools.ts",
      Catalog.targetPath("src/observability/DevTools.ts"),
    ),
    Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
      into: "ServerLayers",
      from: "./observability/DevTools",
      name: "DevToolsLayer",
    }),
  ],
});

export const serverModules = Effect.gen(function* () {
  yield* DevToolsGuide;
  yield* HttpApiEffectApis;
  yield* OpenApiEffectApis;
  yield* HttpDocsEffectApis;
  yield* RpcMetricsEffectApis;
  yield* SqliteDevPermission;
  yield* HttpApi;
  yield* HttpApiOpenapi;
  yield* HttpApiDocs;
  yield* HttpRpc;
  yield* TodoPersistence;
  yield* HttpApiTodos;
  yield* HttpRpcTodos;
  yield* ChatRpc;
  yield* WsPresence;
  yield* Devtools;
});
