import { defineModules, envExample } from "@stack-effect/author/Define";
import { templates } from "@stack-effect/author/Template";
import { devToolsGuide } from "../workspaceGuides";
import { chatMcpChildren } from "./chat-mcp";

const template = templates(new URL("../../templates/", import.meta.url));

export const cliModules = defineModules(import.meta.url, [
  {
    id: "cli-command-hello",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Hello Command",
    description: "A simple hello-world subcommand for the CLI",
    supportedOn: [{ _tag: "kind", kind: "cli" }],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/commands/hello.ts",
        contents: template("./cli-command-hello/src/commands/hello.ts"),
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "AllCommands",
        functionName: "Command.withSubcommands",
        argument: "hello",
        import: {
          moduleSpecifier: "./commands/hello",
          namedImports: ["hello"],
        },
      },
    ],
  },
  {
    id: "cli-chat-driver",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Chat Driver",
    description: "Shared direct-AI chat plumbing for CLI chat commands",
    visibility: "internal",
    supportedOn: [{ _tag: "kind", kind: "cli" }],
    dependencies: [
      {
        _tag: "required-module",
        target: {
          kind: "package",
          name: "domain",
        },
        moduleId: "domain-chat-contracts",
      },
      {
        _tag: "required-module",
        target: {
          kind: "package-ai",
          name: "ai",
        },
        moduleId: "package-ai-chat-service",
      },
    ],
    children: chatMcpChildren("cli"),
    contributions: [
      envExample("ANTHROPIC_API_KEY", {
        group: "AI chat",
        value: "<SECRET-KEY>",
      }),
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/chat/ChatDriver.ts",
        contents: template("./cli-chat-driver/src/chat/ChatDriver.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/chat/ChatCommand.ts",
        contents: template("./cli-chat-driver/src/chat/ChatCommand.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/chat/ChatCommandConfiguration.ts",
        contents: template(
          "./cli-chat-driver/src/chat/ChatCommandConfiguration.ts",
        ),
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
    ],
    nextSteps: [
      "Chat CLI: Set `ANTHROPIC_API_KEY` in the `{{stack:targetPath}}` runtime environment before using chat commands.",
    ],
  },
  {
    id: "cli-command-chat-ask",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Ask Command",
    description: "One-shot AI ask command for CLI applications",
    supportedOn: [{ _tag: "kind", kind: "cli" }],
    dependencies: [
      {
        _tag: "required-module",
        target: "self",
        moduleId: "cli-chat-driver",
      },
    ],
    children: chatMcpChildren("cli"),
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/commands/ask.ts",
        contents: template("./cli-command-chat-ask/src/commands/ask.ts"),
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "AllCommands",
        functionName: "Command.withSubcommands",
        argument: "ask",
        import: {
          moduleSpecifier: "./commands/ask",
          namedImports: ["ask"],
        },
      },
    ],
  },
  {
    id: "cli-command-chat-terminal",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Chat Command",
    description: "Interactive terminal AI chat command for CLI applications",
    supportedOn: [{ _tag: "kind", kind: "cli" }],
    dependencies: [
      {
        _tag: "required-module",
        target: "self",
        moduleId: "cli-chat-driver",
      },
    ],
    children: chatMcpChildren("cli"),
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/commands/chat.ts",
        contents: template("./cli-command-chat-terminal/src/commands/chat.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/chat/TerminalChat.ts",
        contents: template(
          "./cli-command-chat-terminal/src/chat/TerminalChat.ts",
        ),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "effect-boxes",
        value: "^0.18.1",
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "AllCommands",
        functionName: "Command.withSubcommands",
        argument: "chat",
        import: {
          moduleSpecifier: "./commands/chat",
          namedImports: ["chat"],
        },
      },
    ],
  },
  {
    id: "cli-devtools",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Effect DevTools",
    description: "Optional Effect DevTools tracer layer for CLI apps",
    supportedOn: [{ _tag: "kind", kind: "cli" }],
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
        targetVariable: "RuntimeLayers",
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
