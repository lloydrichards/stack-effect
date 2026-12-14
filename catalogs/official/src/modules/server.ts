import { defineModules, envExample } from "@stack-effect/author/Define";
import { templates } from "@stack-effect/author/Template";
import { workspaceEffectApis } from "../workspaceEffectApis";
import { devToolsGuide } from "../workspaceGuides";
import { chatMcpChildren } from "./chat-mcp";

const template = templates(new URL("../../templates/", import.meta.url));

const serverKind = "server";
const packageKind = "package";

const domainTarget = {
  kind: packageKind,
  name: "domain",
};

const aiTarget = {
  kind: "package-ai",
  name: "ai",
};

const presenceTarget = {
  kind: packageKind,
  name: "presence",
};

const dbTarget = {
  kind: "package-db",
  name: "db",
};

// Modules that serve HTTP API groups append them here, so the OpenAPI document
// and the docs page cover them in either install order.
const documentedApiSeam = {
  path: "{{stack:targetPath}}/src/api/DocumentedApi.ts",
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

export const serverModules = defineModules(import.meta.url, [
  devToolsGuide.module,
  {
    ...httpApiEffectApis.module,
    contributions: [
      ...httpApiEffectApis.module.contributions,
      {
        _tag: "tsconfig-effect-unstable-apis",
        path: "{{stack:targetPath}}/packages/config-typescript/base.json",
        when: "telemetryMetrics",
        modules: [
          "effect/http/HttpMethod#isHttpMethod",
          "effect/http/HttpServerError#causeResponseStripped",
        ],
      },
    ],
  },
  openApiEffectApis.module,
  httpDocsEffectApis.module,
  {
    ...rpcMetricsEffectApis.module,
    contributions: rpcMetricsEffectApis.module.contributions.map((entry) => ({
      ...entry,
      when: "telemetryMetrics",
    })),
  },
  {
    id: "server-sqlite-dev-permission",
    title: "SQLite FFI Permission (Deno)",
    description: "Enable SQLite FFI access in generated Deno server scripts",
    visibility: "internal",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "kind", kind: serverKind }],
    dependencies: [],
    contributions: [],
  },
  {
    id: "server-http-api",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "HTTP API Endpoints",
    description: "REST API endpoints with Effect HTTP",
    supportedOn: [{ _tag: "kind", kind: serverKind }],
    dependencies: [
      httpApiEffectApis.dependency,
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-api-contracts",
      },
    ],
    contributions: [
      envExample("HELLO_RATE_LIMIT", {
        group: "Server",
        comment: "Requests per minute for GET /hello. Zero disables the limit.",
        value: "0",
      }),
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/api/Health.ts",
        contents: template("./server-http-api/src/Api/Health.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/api/Hello.ts",
        contents: template("./server-http-api/src/Api/Hello.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/api/HelloRateLimit.ts",
        contents: template("./server-http-api/src/Api/HelloRateLimit.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/api/DocumentedApi.ts",
        contents: template("./server-http-api/src/Api/DocumentedApi.ts"),
      },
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
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
      },
    ],
    nextSteps: [
      "To limit GET /hello, set HELLO_RATE_LIMIT to the requests per minute allowed per server process. The default is 0, which disables the limit.",
    ],
  },
  {
    id: "server-http-api-openapi",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "OpenAPI Document",
    description:
      "Serve the OpenAPI document for the server's typed HTTP APIs at /openapi.json",
    supportedOn: [{ _tag: "kind", kind: serverKind }],
    dependencies: [
      openApiEffectApis.dependency,
      {
        _tag: "required-module",
        target: "self",
        moduleId: "server-http-api",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/api/OpenApi.ts",
        contents: template("./server-http-api-openapi/src/Api/OpenApi.ts"),
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "AllRouters",
        functionName: "Layer.mergeAll",
        argument: "OpenApiRoutes",
        import: {
          moduleSpecifier: "./api/OpenApi",
          namedImports: ["OpenApiRoutes"],
        },
      },
    ],
    nextSteps: [
      "Request /openapi.json for the OpenAPI document. Add any groups you serve to src/api/DocumentedApi.ts. Modules such as the Todo HTTP API register their own groups there.",
    ],
  },
  {
    id: "server-http-api-docs",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Scalar API Reference",
    description:
      "Interactive Scalar API reference for the server's typed HTTP APIs at /docs",
    supportedOn: [{ _tag: "kind", kind: serverKind }],
    dependencies: [
      httpDocsEffectApis.dependency,
      {
        _tag: "required-module",
        target: "self",
        moduleId: "server-http-api",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/api/Docs.ts",
        contents: template("./server-http-api-docs/src/Api/Docs.ts"),
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "AllRouters",
        functionName: "Layer.mergeAll",
        argument: "ApiDocsRoutes",
        import: {
          moduleSpecifier: "./api/Docs",
          namedImports: ["ApiDocsRoutes"],
        },
      },
    ],
    nextSteps: [
      "Open /docs on the server for the Scalar API reference of the groups in src/api/DocumentedApi.ts. It uses Effect's bundled Scalar build without Scalar's hosted fonts, so it loads without network access.",
    ],
  },
  {
    id: "server-http-rpc",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "HTTP RPC Streaming Handler",
    description: "RPC streaming server with tick handler",
    supportedOn: [{ _tag: "kind", kind: serverKind }],
    dependencies: [
      rpcMetricsEffectApis.dependency,
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-rpc-contracts",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/rpc/Event.ts",
        contents: template("./server-http-rpc/src/Rpc/Event.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "AllRouters",
        functionName: "Layer.mergeAll",
        argument: "EventRpcRoutes",
        import: {
          moduleSpecifier: "./rpc/Event",
          namedImports: ["EventRpcRoutes"],
        },
      },
    ],
  },
  {
    id: "server-todo-persistence",
    title: "Todo Persistence",
    description:
      "Loads the Todo repository and migrations from the selected database package",
    visibility: "internal",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "kind", kind: serverKind }],
    dependencies: [
      {
        _tag: "required-module",
        target: dbTarget,
        moduleId: "package-db-todo-repository",
        role: "database",
      },
    ],
    contributions: [
      ...[
        envExample("DATABASE_FILE", {
          group: "Database",
        }),
        envExample("MIGRATIONS_DIRECTORY", {
          group: "Database",
          comment: "Absolute path to the SQLite migrations directory.",
        }),
      ].map((entry) => ({
        ...entry,
        whenDependency: { role: "database", moduleId: "package-db-sqlite" },
      })),
      ...[
        envExample("DATABASE_URL", {
          group: "Database",
          value:
            "postgres://stack_effect:stack_effect@localhost:5432/stack_effect",
        }),
        envExample("DATABASE_MAX_CONNECTIONS", {
          group: "Database",
          value: "10",
        }),
      ].map((entry) => ({
        ...entry,
        whenDependency: { role: "database", moduleId: "package-db-postgres" },
      })),
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "{{stack:dependencyPackage=server-todo-persistence/database}}",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/services/TodoRepository.ts",
        contents: template(
          "./server-todo-repository/src/Services/TodoRepository.ts",
        ),
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "RouterDependencies",
        functionName: "Layer.mergeAll",
        argument: "TodoRepositoryLayer",
        import: {
          moduleSpecifier: "./services/TodoRepository",
          namedImports: ["TodoRepositoryLayer"],
        },
      },
    ],
  },
  {
    id: "server-http-api-todos",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Todo Endpoints (HTTP API)",
    description: "Persistent Todo CRUD endpoints over Effect HTTP API",
    supportedOn: [{ _tag: "kind", kind: serverKind }],
    dependencies: [
      {
        _tag: "required-module",
        target: "self",
        moduleId: "server-http-api",
      },
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-todo-http-contracts",
      },
      {
        _tag: "required-module",
        target: "self",
        moduleId: "server-todo-persistence",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/api/Todo.ts",
        contents: template("./server-http-api-todos/src/Api/Todo.ts"),
      },
      {
        _tag: "ts-call-arg",
        ...documentedApiSeam,
        argument: "TodoGroup",
        import: {
          moduleSpecifier: "@repo/domain/TodoApi",
          namedImports: ["TodoGroup"],
        },
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "AllRouters",
        functionName: "Layer.mergeAll",
        argument: "TodoRoutes",
        import: {
          moduleSpecifier: "./api/Todo",
          namedImports: ["TodoRoutes"],
        },
      },
    ],
  },
  {
    id: "server-http-rpc-todos",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Todo Operations (HTTP RPC)",
    description: "Persistent Todo CRUD operations on the shared HTTP RPC route",
    supportedOn: [{ _tag: "kind", kind: serverKind }],
    dependencies: [
      {
        _tag: "required-module",
        target: "self",
        moduleId: "server-http-rpc",
      },
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-todo-rpc-contracts",
      },
      {
        _tag: "required-module",
        target: "self",
        moduleId: "server-todo-persistence",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/rpc/Todo.ts",
        contents: template("./server-http-rpc-todos/src/Rpc/Todo.ts"),
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/rpc/Event.ts",
        targetVariable: "RpcHandlers",
        functionName: "Layer.mergeAll",
        argument: "TodoRpcHandlers",
        import: {
          moduleSpecifier: "./Todo",
          namedImports: ["TodoRpcHandlers"],
        },
      },
    ],
  },
  {
    id: "server-chat-rpc",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "AI Chat Handler",
    description: "AI chat RPC handler with tool support",
    supportedOn: [{ _tag: "kind", kind: serverKind }],
    dependencies: [
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-chat-contracts",
      },
      {
        _tag: "required-module",
        target: aiTarget,
        moduleId: "package-ai-chat-service",
      },
    ],
    children: chatMcpChildren("server"),
    contributions: [
      envExample("ANTHROPIC_API_KEY", {
        group: "AI chat",
        value: "<SECRET-KEY>",
      }),
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/rpc/Chat.ts",
        contents: template("./server-chat-rpc/src/Rpc/Chat.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/runtime/ChatSessions.ts",
        contents: template("./server-chat-rpc/src/runtime/ChatSessions.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/runtime/ChatRuntime.ts",
        contents: template("./server-chat-rpc/src/runtime/ChatRuntime.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/ai",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "AllRouters",
        functionName: "Layer.mergeAll",
        argument: "ChatRpcRoutes",
        import: {
          moduleSpecifier: "./rpc/Chat",
          namedImports: ["ChatRpcRoutes"],
        },
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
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
  },
  {
    id: "server-ws-presence",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "WebSocket Presence Handler",
    description: "Real-time presence tracking over WebSocket RPC",
    supportedOn: [{ _tag: "kind", kind: serverKind }],
    dependencies: [
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-ws-contracts",
      },
      {
        _tag: "required-module",
        target: presenceTarget,
        moduleId: "package-presence-service",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/rpc/Presence.ts",
        contents: template("./server-ws-presence/src/Rpc/Presence.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/presence",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "AllRouters",
        functionName: "Layer.mergeAll",
        argument: "PresenceRpcRoutes",
        import: {
          moduleSpecifier: "./rpc/Presence",
          namedImports: ["PresenceRpcRoutes"],
        },
      },
    ],
  },
  {
    id: "server-devtools",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Effect DevTools",
    description: "Optional Effect DevTools tracer layer for server apps",
    supportedOn: [{ _tag: "kind", kind: serverKind }],
    dependencies: [devToolsGuide.dependency],
    contributions: [
      envExample("DEVTOOLS", {
        group: "DevTools",
        value: "false",
      }),
      envExample("DEVTOOLS_URL", {
        group: "DevTools",
        value: "ws://localhost:34437",
      }),
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/observability/DevTools.ts",
        contents: template("./server-devtools/src/observability/DevTools.ts"),
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "ServerLayers",
        functionName: "Layer.mergeAll",
        argument: "DevToolsLayer",
        import: {
          moduleSpecifier: "./observability/DevTools",
          namedImports: ["DevToolsLayer"],
        },
      },
    ],
  },
]);
