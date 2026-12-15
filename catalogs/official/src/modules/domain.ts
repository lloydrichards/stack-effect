import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import * as Targets from "../targetRegistry";

const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

const domainTarget = Targets.Package.named("domain");

const McpClient = Catalog.module("domain-mcp-client", {
  title: "MCP Client Errors",
  description: "Shared content failures for MCP client capabilities",
  visibility: "internal",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [domainTarget],
  contributions: [
    Catalog.copy(
      "templates/domain-mcp-client/src/McpClient.ts",
      Catalog.targetPath("src/McpClient.ts"),
    ),
    pkg.export("./McpClient", "./src/McpClient.ts"),
  ],
});

export const McpServerPrompts = Catalog.module("domain-mcp-server-prompts", {
  title: "MCP Server Prompt Arguments",
  description: "Public inputs for the greeting and workshop briefing prompts",
  visibility: "internal",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [domainTarget],
  contributions: [
    Catalog.copy(
      "templates/domain-mcp-server-prompts/src/McpServerPrompt.ts",
      Catalog.targetPath("src/McpServerPrompt.ts"),
    ),
    pkg.export("./McpServerPrompt", "./src/McpServerPrompt.ts"),
  ],
});

export const McpResources = Catalog.module("domain-mcp-resources", {
  title: "MCP Resource Schemas",
  description: "Shared resource selection schemas for app-owned MCP clients",
  visibility: "internal",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [domainTarget],
  dependencies: [
    Catalog.requiresModule(McpClient, {
      on: domainTarget,
    }),
  ],
  contributions: [
    Catalog.copy(
      "templates/domain-mcp-resources/src/McpResource.ts",
      Catalog.targetPath("src/McpResource.ts"),
    ),
    pkg.export("./McpResource", "./src/McpResource.ts"),
  ],
});

const McpPrompts = Catalog.module("domain-mcp-prompts", {
  title: "MCP Prompt Schemas",
  description:
    "Shared prompt selection, discovery, message schemas, and errors for app-owned MCP clients",
  visibility: "internal",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [domainTarget],
  dependencies: [
    Catalog.requiresModule(McpClient, {
      on: domainTarget,
    }),
  ],
  contributions: [
    Catalog.copy(
      "templates/domain-mcp-prompts/src/McpPrompt.ts",
      Catalog.targetPath("src/McpPrompt.ts"),
    ),
    pkg.export("./McpPrompt", "./src/McpPrompt.ts"),
  ],
});

export const ChatContracts = Catalog.module("domain-chat-contracts", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "AI Chat Contracts",
  description:
    "Chat stream protocol, message schemas, and client state machine",
  visibility: "internal",
  on: [domainTarget],
  contributions: [
    Catalog.copy(
      "templates/domain-chat-contracts/src/ChatTurnOptions.ts",
      Catalog.targetPath("src/ChatTurnOptions.ts"),
      {
        createOnly: true,
      },
    ),
    pkg.export("./ChatTurnOptions", "./src/ChatTurnOptions.ts"),
    Catalog.copy(
      "templates/domain-chat-contracts/src/Chat.ts",
      Catalog.targetPath("src/Chat.ts"),
    ),
    Catalog.copy(
      "templates/domain-chat-contracts/src/ChatRpc.ts",
      Catalog.targetPath("src/ChatRpc.ts"),
    ),
    pkg.export("./Chat", "./src/Chat.ts"),
    pkg.export("./ChatRpc", "./src/ChatRpc.ts"),
  ],
});

export const ChatMcpOptions = Catalog.module("domain-chat-mcp-options", {
  title: "Chat Prompt Options (MCP)",
  description: "Compose MCP prompt selection into chat requests",
  visibility: "internal",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [domainTarget],
  dependencies: [
    Catalog.requiresModule(ChatContracts, {
      on: domainTarget,
    }),
    Catalog.requiresModule(McpPrompts, {
      on: domainTarget,
    }),
  ],
  contributions: [
    {
      _tag: "ts-object-field",
      path: Catalog.targetPath("src/ChatTurnOptions.ts"),
      targetVariable: "ChatTurnOptions",
      functionName: "Schema.Struct",
      field: "prompt",
      value: "Schema.optional(McpPromptSelection)",
      import: {
        moduleSpecifier: "./McpPrompt",
        namedImports: ["McpPromptSelection"],
      },
    },
  ],
});

export const ChatMcpPrompts = Catalog.module("domain-chat-mcp-prompts", {
  title: "Chat Prompt RPC Contracts (MCP)",
  description: "Optional server chat prompt selection and discovery contracts",
  visibility: "internal",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [domainTarget],
  dependencies: [
    Catalog.requiresModule(ChatMcpOptions, {
      on: domainTarget,
    }),
  ],
  contributions: [
    Catalog.copy(
      "templates/domain-chat-mcp-prompts/src/McpPromptRpc.ts",
      Catalog.targetPath("src/McpPromptRpc.ts"),
    ),
    pkg.export("./McpPromptRpc", "./src/McpPromptRpc.ts"),
  ],
});

export const ApiContracts = Catalog.module("domain-api-contracts", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "HTTP API Contracts",
  description: "Shared domain schemas and RPC definitions",
  visibility: "internal",
  on: [domainTarget],
  contributions: [
    Catalog.copy(
      "templates/domain-api-contracts/src/Api.ts",
      Catalog.targetPath("src/Api.ts"),
    ),
    pkg.export("./Api", "./src/Api.ts"),
  ],
});

export const RpcContracts = Catalog.module("domain-rpc-contracts", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "HTTP RPC Streaming Contracts",
  description: "Shared RPC definitions for streaming over HTTP",
  visibility: "internal",
  on: [domainTarget],
  contributions: [
    Catalog.copy(
      "templates/domain-rpc-contracts/src/Rpc.ts",
      Catalog.targetPath("src/Rpc.ts"),
    ),
    pkg.export("./Rpc", "./src/Rpc.ts"),
  ],
});

export const TodoContracts = Catalog.module("domain-todo-contracts", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Todo Schemas",
  description: "Shared Todo schemas and errors",
  visibility: "internal",
  on: [domainTarget],
  contributions: [
    Catalog.copy(
      "templates/domain-todo-contracts/src/Todo.ts",
      Catalog.targetPath("src/Todo.ts"),
    ),
    pkg.export("./Todo", "./src/Todo.ts"),
  ],
});

export const TodoHttpContracts = Catalog.module("domain-todo-http-contracts", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Todo Contracts (HTTP API)",
  description: "Todo HTTP API contract",
  visibility: "internal",
  on: [domainTarget],
  dependencies: [
    Catalog.requiresModule(TodoContracts, {
      on: domainTarget,
    }),
    Catalog.requiresModule(ApiContracts, {
      on: domainTarget,
    }),
  ],
  contributions: [
    Catalog.copy(
      "templates/domain-todo-http-contracts/src/TodoApi.ts",
      Catalog.targetPath("src/TodoApi.ts"),
    ),
    pkg.export("./TodoApi", "./src/TodoApi.ts"),
  ],
});

export const TodoRpcContracts = Catalog.module("domain-todo-rpc-contracts", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Todo Contracts (HTTP RPC)",
  description: "Todo RPC contract merged into the server RPC group",
  visibility: "internal",
  on: [domainTarget],
  dependencies: [
    Catalog.requiresModule(TodoContracts, {
      on: domainTarget,
    }),
    Catalog.requiresModule(RpcContracts, {
      on: domainTarget,
    }),
  ],
  contributions: [
    Catalog.copy(
      "templates/domain-todo-rpc-contracts/src/TodoRpc.ts",
      Catalog.targetPath("src/TodoRpc.ts"),
    ),
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/Rpc.ts"),
      targetVariable: "RpcApi",
      functionName: "EventRpc.merge",
      argument: "TodoRpc",
      import: {
        moduleSpecifier: "./TodoRpc",
        namedImports: ["TodoRpc"],
      },
    },
    pkg.export("./TodoRpc", "./src/TodoRpc.ts"),
  ],
});

const ChatManagedContracts = Catalog.module("domain-chat-managed-contracts", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Managed Chat RPC Contracts",
  description: "Managed chat send, watch, and interrupt RPC definitions",
  visibility: "internal",
  on: [domainTarget],
  dependencies: [
    Catalog.requiresModule(ChatContracts, {
      on: domainTarget,
    }),
  ],
  contributions: [
    Catalog.copy(
      "templates/domain-chat-managed-contracts/src/ChatManagedRpc.ts",
      Catalog.targetPath("src/ChatManagedRpc.ts"),
    ),
    pkg.export("./ChatManagedRpc", "./src/ChatManagedRpc.ts"),
  ],
});

export const WsContracts = Catalog.module("domain-ws-contracts", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "WebSocket Presence Contracts",
  description: "WebSocket RPC definitions for real-time presence",
  visibility: "internal",
  on: [domainTarget],
  contributions: [
    Catalog.copy(
      "templates/domain-ws-contracts/src/WebSocket.ts",
      Catalog.targetPath("src/WebSocket.ts"),
    ),
    pkg.export("./WebSocket", "./src/WebSocket.ts"),
  ],
});

export const domainModules = Effect.gen(function* () {
  yield* McpClient;
  yield* McpServerPrompts;
  yield* McpResources;
  yield* McpPrompts;
  yield* ChatMcpOptions;
  yield* ChatMcpPrompts;
  yield* ApiContracts;
  yield* RpcContracts;
  yield* TodoContracts;
  yield* TodoHttpContracts;
  yield* TodoRpcContracts;
  yield* ChatContracts;
  yield* ChatManagedContracts;
  yield* WsContracts;
});
