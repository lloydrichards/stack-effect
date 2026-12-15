import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import * as Targets from "../targetRegistry";
import { devToolsGuide } from "../workspaceGuides";
import { chatMcpChildren } from "./chat-mcp";
import * as Domain from "./domain";
import * as Packages from "./packages";

const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

const CommandHello = Catalog.module("cli-command-hello", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Hello Command",
  description: "A simple hello-world subcommand for the CLI",
  on: [Targets.Cli],
  contributions: [
    Catalog.copy(
      "templates/cli-command-hello/src/commands/hello.ts",
      Catalog.targetPath("src/commands/hello.ts"),
    ),
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/index.ts"),
      targetVariable: "AllCommands",
      functionName: "Command.withSubcommands",
      argument: "hello",
      import: {
        moduleSpecifier: "./commands/hello",
        namedImports: ["hello"],
      },
    },
  ],
});

const ChatDriver = Catalog.module("cli-chat-driver", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Chat Driver",
  description: "Shared direct-AI chat plumbing for CLI chat commands",
  visibility: "internal",
  on: [Targets.Cli],
  dependencies: [
    Catalog.requiresModule(Domain.ChatContracts, {
      on: Targets.Package.named("domain"),
    }),
    Catalog.requiresModule(Packages.AiChatService, {
      on: Targets.AiPackage.named("ai"),
    }),
  ],
  children: chatMcpChildren("cli"),
  contributions: [
    Catalog.envExample("ANTHROPIC_API_KEY", {
      group: "AI chat",
      value: "<SECRET-KEY>",
    }),
    Catalog.copy(
      "templates/cli-chat-driver/src/chat/ChatDriver.ts",
      Catalog.targetPath("src/chat/ChatDriver.ts"),
    ),
    Catalog.copy(
      "templates/cli-chat-driver/src/chat/ChatCommand.ts",
      Catalog.targetPath("src/chat/ChatCommand.ts"),
    ),
    Catalog.copy(
      "templates/cli-chat-driver/src/chat/ChatCommandConfiguration.ts",
      Catalog.targetPath("src/chat/ChatCommandConfiguration.ts"),
    ),
    pkg.dependency("@repo/ai", Catalog.workspaceDependency),
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
  ],
  nextSteps: [
    "Chat CLI: Set `ANTHROPIC_API_KEY` in the `{{stack:targetPath}}` runtime environment before using chat commands.",
  ],
});

const CommandChatAsk = Catalog.module("cli-command-chat-ask", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Ask Command",
  description: "One-shot AI ask command for CLI applications",
  on: [Targets.Cli],
  dependencies: [Catalog.requiresModule(ChatDriver)],
  children: chatMcpChildren("cli"),
  contributions: [
    Catalog.copy(
      "templates/cli-command-chat-ask/src/commands/ask.ts",
      Catalog.targetPath("src/commands/ask.ts"),
    ),
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/index.ts"),
      targetVariable: "AllCommands",
      functionName: "Command.withSubcommands",
      argument: "ask",
      import: {
        moduleSpecifier: "./commands/ask",
        namedImports: ["ask"],
      },
    },
  ],
});

const CommandChatTerminal = Catalog.module("cli-command-chat-terminal", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Chat Command",
  description: "Interactive terminal AI chat command for CLI applications",
  on: [Targets.Cli],
  dependencies: [Catalog.requiresModule(ChatDriver)],
  children: chatMcpChildren("cli"),
  contributions: [
    Catalog.copy(
      "templates/cli-command-chat-terminal/src/commands/chat.ts",
      Catalog.targetPath("src/commands/chat.ts"),
    ),
    Catalog.copy(
      "templates/cli-command-chat-terminal/src/chat/TerminalChat.ts",
      Catalog.targetPath("src/chat/TerminalChat.ts"),
    ),
    pkg.dependency("effect-boxes", "^0.18.1"),
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/index.ts"),
      targetVariable: "AllCommands",
      functionName: "Command.withSubcommands",
      argument: "chat",
      import: {
        moduleSpecifier: "./commands/chat",
        namedImports: ["chat"],
      },
    },
  ],
});

const Devtools = Catalog.module("cli-devtools", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Effect DevTools",
  description: "Optional Effect DevTools tracer layer for CLI apps",
  on: [Targets.Cli],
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
      into: "RuntimeLayers",
      from: "./observability/DevTools",
      name: "DevToolsLayer",
    }),
  ],
});

export const cliModules = Effect.gen(function* () {
  yield* CommandHello;
  yield* ChatDriver;
  yield* CommandChatAsk;
  yield* CommandChatTerminal;
  yield* Devtools;
});
