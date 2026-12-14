import { defineModules } from "@stack-effect/author/Define";
import { templates } from "@stack-effect/author/Template";

const template = templates(new URL("../../templates/", import.meta.url));

const packageKind = "package";

const domainTarget = {
  kind: packageKind,
  name: "domain",
};

export const domainModules = defineModules(import.meta.url, [
  {
    id: "domain-mcp-client",
    title: "MCP Client Errors",
    description: "Shared content failures for MCP client capabilities",
    visibility: "internal",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "identity", identity: domainTarget }],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/McpClient.ts",
        contents: template("./domain-mcp-client/src/McpClient.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./McpClient",
        value: "./src/McpClient.ts",
      },
    ],
  },
  {
    id: "domain-mcp-server-prompts",
    title: "MCP Server Prompt Arguments",
    description: "Public inputs for the greeting and workshop briefing prompts",
    visibility: "internal",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "identity", identity: domainTarget }],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/McpServerPrompt.ts",
        contents: template(
          "./domain-mcp-server-prompts/src/McpServerPrompt.ts",
        ),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./McpServerPrompt",
        value: "./src/McpServerPrompt.ts",
      },
    ],
  },
  {
    id: "domain-mcp-resources",
    title: "MCP Resource Schemas",
    description: "Shared resource selection schemas for app-owned MCP clients",
    visibility: "internal",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "identity", identity: domainTarget }],
    dependencies: [
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-mcp-client",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/McpResource.ts",
        contents: template("./domain-mcp-resources/src/McpResource.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./McpResource",
        value: "./src/McpResource.ts",
      },
    ],
  },
  {
    id: "domain-mcp-prompts",
    title: "MCP Prompt Schemas",
    description:
      "Shared prompt selection, discovery, message schemas, and errors for app-owned MCP clients",
    visibility: "internal",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "identity", identity: domainTarget }],
    dependencies: [
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-mcp-client",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/McpPrompt.ts",
        contents: template("./domain-mcp-prompts/src/McpPrompt.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./McpPrompt",
        value: "./src/McpPrompt.ts",
      },
    ],
  },
  {
    id: "domain-chat-mcp-options",
    title: "Chat Prompt Options (MCP)",
    description: "Compose MCP prompt selection into chat requests",
    visibility: "internal",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "identity", identity: domainTarget }],
    dependencies: [
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-chat-contracts",
      },
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-mcp-prompts",
      },
    ],
    contributions: [
      {
        _tag: "ts-object-field",
        path: "{{stack:targetPath}}/src/ChatTurnOptions.ts",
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
  },
  {
    id: "domain-chat-mcp-prompts",
    title: "Chat Prompt RPC Contracts (MCP)",
    description:
      "Optional server chat prompt selection and discovery contracts",
    visibility: "internal",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "identity", identity: domainTarget }],
    dependencies: [
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-chat-mcp-options",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/McpPromptRpc.ts",
        contents: template("./domain-chat-mcp-prompts/src/McpPromptRpc.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./McpPromptRpc",
        value: "./src/McpPromptRpc.ts",
      },
    ],
  },
  {
    id: "domain-api-contracts",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "HTTP API Contracts",
    description: "Shared domain schemas and RPC definitions",
    visibility: "internal",
    supportedOn: [
      {
        _tag: "identity",
        identity: domainTarget,
      },
    ],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/Api.ts",
        contents: template("./domain-api-contracts/src/Api.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./Api",
        value: "./src/Api.ts",
      },
    ],
  },
  {
    id: "domain-rpc-contracts",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "HTTP RPC Streaming Contracts",
    description: "Shared RPC definitions for streaming over HTTP",
    visibility: "internal",
    supportedOn: [
      {
        _tag: "identity",
        identity: domainTarget,
      },
    ],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/Rpc.ts",
        contents: template("./domain-rpc-contracts/src/Rpc.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./Rpc",
        value: "./src/Rpc.ts",
      },
    ],
  },
  {
    id: "domain-todo-contracts",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Todo Schemas",
    description: "Shared Todo schemas and errors",
    visibility: "internal",
    supportedOn: [
      {
        _tag: "identity",
        identity: domainTarget,
      },
    ],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/Todo.ts",
        contents: template("./domain-todo-contracts/src/Todo.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./Todo",
        value: "./src/Todo.ts",
      },
    ],
  },
  {
    id: "domain-todo-http-contracts",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Todo Contracts (HTTP API)",
    description: "Todo HTTP API contract",
    visibility: "internal",
    supportedOn: [{ _tag: "identity", identity: domainTarget }],
    dependencies: [
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-todo-contracts",
      },
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-api-contracts",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/TodoApi.ts",
        contents: template("./domain-todo-http-contracts/src/TodoApi.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./TodoApi",
        value: "./src/TodoApi.ts",
      },
    ],
  },
  {
    id: "domain-todo-rpc-contracts",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Todo Contracts (HTTP RPC)",
    description: "Todo RPC contract merged into the server RPC group",
    visibility: "internal",
    supportedOn: [{ _tag: "identity", identity: domainTarget }],
    dependencies: [
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-todo-contracts",
      },
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-rpc-contracts",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/TodoRpc.ts",
        contents: template("./domain-todo-rpc-contracts/src/TodoRpc.ts"),
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/Rpc.ts",
        targetVariable: "RpcApi",
        functionName: "EventRpc.merge",
        argument: "TodoRpc",
        import: {
          moduleSpecifier: "./TodoRpc",
          namedImports: ["TodoRpc"],
        },
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./TodoRpc",
        value: "./src/TodoRpc.ts",
      },
    ],
  },
  {
    id: "domain-chat-contracts",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "AI Chat Contracts",
    description:
      "Chat stream protocol, message schemas, and client state machine",
    visibility: "internal",
    supportedOn: [
      {
        _tag: "identity",
        identity: domainTarget,
      },
    ],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/ChatTurnOptions.ts",
        contents: template("./domain-chat-contracts/src/ChatTurnOptions.ts"),
        createOnly: true,
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./ChatTurnOptions",
        value: "./src/ChatTurnOptions.ts",
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/Chat.ts",
        contents: template("./domain-chat-contracts/src/Chat.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/ChatRpc.ts",
        contents: template("./domain-chat-contracts/src/ChatRpc.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./Chat",
        value: "./src/Chat.ts",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./ChatRpc",
        value: "./src/ChatRpc.ts",
      },
    ],
  },
  {
    id: "domain-chat-managed-contracts",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Managed Chat RPC Contracts",
    description: "Managed chat send, watch, and interrupt RPC definitions",
    visibility: "internal",
    supportedOn: [
      {
        _tag: "identity",
        identity: domainTarget,
      },
    ],
    dependencies: [
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-chat-contracts",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/ChatManagedRpc.ts",
        contents: template(
          "./domain-chat-managed-contracts/src/ChatManagedRpc.ts",
        ),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./ChatManagedRpc",
        value: "./src/ChatManagedRpc.ts",
      },
    ],
  },
  {
    id: "domain-ws-contracts",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "WebSocket Presence Contracts",
    description: "WebSocket RPC definitions for real-time presence",
    visibility: "internal",
    supportedOn: [
      {
        _tag: "identity",
        identity: domainTarget,
      },
    ],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/WebSocket.ts",
        contents: template("./domain-ws-contracts/src/WebSocket.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./WebSocket",
        value: "./src/WebSocket.ts",
      },
    ],
  },
]);
