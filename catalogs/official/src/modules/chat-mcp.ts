import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import * as Targets from "../targetRegistry";
import { mcp, workspaceGuide } from "../workspaceGuides";
import * as Domain from "./domain";

const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

const connectionGuide = workspaceGuide(
  mcp,
  "mcp-chat-connection",
  "Chat MCP Connection Guide",
  "./chat-mcp/connection.md",
);

const capabilityGuides = {
  tools: workspaceGuide(
    mcp,
    "mcp-chat-tools",
    "Remote Chat Tools Guide",
    "./chat-mcp/tools.md",
  ),
  resources: workspaceGuide(
    mcp,
    "mcp-chat-resources",
    "Chat Resources Guide",
    "./chat-mcp/resources.md",
  ),
};

const promptGuides = {
  cli: workspaceGuide(
    mcp,
    "mcp-chat-prompts-cli",
    "CLI Chat Prompts Guide",
    "./chat-mcp/cli-prompts.md",
  ),
  server: workspaceGuide(
    mcp,
    "mcp-chat-prompts-server",
    "Chat API Prompts Guide",
    "./chat-mcp/server-prompts.md",
  ),
};

const capabilities = [
  {
    id: "tools",
    title: "Remote Tools (MCP)",
    description: "Use local and remote tools in the same chat turn",
    maker: "readMcpToolkit",
    file: "McpTools.ts",
  },
  {
    id: "resources",
    title: "Remote Resources (MCP)",
    description: "Add selected remote text resources to the chat context",
    maker: "McpResources",
    file: "McpResources.ts",
  },
  {
    id: "prompts",
    title: "Remote Prompts (MCP)",
    description: "Add a selected remote prompt and its arguments to chat",
    maker: "readMcpPrompt",
    file: "McpPrompts.ts",
  },
] as const;

type AppKind = "server" | "cli";

export const chatMcpChildren = (kind: AppKind) => [
  {
    moduleId: `${kind}-chat-mcp`,
    requirement: "optional" as const,
  },
];

const mcpClientSource = (options?: { createOnly: boolean }) =>
  Catalog.copy(
    "templates/chat-mcp/src/McpClient.ts",
    Catalog.targetPath("src/mcp/McpClient.ts"),
    options,
  );

const McpObserver = Catalog.module("package-observability-chat-mcp", {
  title: "MCP Chat Preparation Observer",
  description:
    "Shared instrumentation for MCP operations that prepare chat turns",
  visibility: "internal",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [Targets.Package.named("observability")],
  contributions: [
    Catalog.copy(
      "templates/package-observability-chat-mcp/src/Mcp.ts",
      Catalog.targetPath("src/Mcp.ts"),
    ),
    pkg.export("./Mcp", "./src/Mcp.ts"),
  ],
});

const McpTelemetryWiring = Catalog.module("chat-mcp-telemetry-wiring", {
  title: "Chat MCP Observer Dependency",
  description: "Connects chat MCP operations to the shared observer",
  visibility: "internal",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [Targets.Server, Targets.Cli],
  dependencies: [
    Catalog.requiresModule(McpObserver, {
      on: Targets.Package.named("observability"),
    }),
  ],
  contributions: [
    pkg.dependency("@repo/observability", Catalog.workspaceDependency),
  ],
});

const ConnectionGuide = Catalog.module(
  connectionGuide.id,
  connectionGuide.options,
);

const ToolsGuide = Catalog.module(
  capabilityGuides.tools.id,
  capabilityGuides.tools.options,
);

const ResourcesGuide = Catalog.module(
  capabilityGuides.resources.id,
  capabilityGuides.resources.options,
);

const CliPromptsGuide = Catalog.module(
  promptGuides.cli.id,
  promptGuides.cli.options,
);

const ServerPromptsGuide = Catalog.module(
  promptGuides.server.id,
  promptGuides.server.options,
);

const chatConnection = (kind: AppKind) => {
  const parent = kind === "server" ? "server-chat-rpc" : "cli-chat-driver";

  const runtime =
    kind === "server" ? "runtime/ChatRuntime.ts" : "chat/ChatDriver.ts";

  const driver = kind === "server" ? "makeChatRuntime" : "makeGenerate";
  const ai = kind === "server" ? "ai" : "turn.ai";
  const importPath = "../mcp/McpClient";
  const connection = `${kind}-chat-mcp`;

  const Connection = Catalog.module(connection, {
    title: "Chat MCP Connection",
    description:
      "An app-owned HTTP MCP connection shared by the selected chat capabilities",
    visibility: "public",
    children: [
      ...capabilities.map(({ id }) => ({
        moduleId: `${connection}-${id}`,
        requirement: "optional" as const,
      })),
      {
        moduleId: `${connection}-telemetry`,
        requirement: "optional" as const,
      },
    ],
    supportedRuntimes: ["bun", "node", "deno"],
    on: [kind],
    dependencies: [connectionGuide.dependency, Catalog.requiresModule(parent)],
    contributions: [
      Catalog.envExample("MCP_SERVER_URL", {
        group: "MCP",
        value: "http://localhost:9009/mcp",
      }),
      Catalog.envExample("MCP_AUTH_TOKEN", {
        group: "MCP",
        value: "<SECRET-KEY>",
        commented: true,
      }),
      Catalog.envExample("MCP_PROTOCOL_VERSION", {
        group: "MCP",
        value: "2026-07-28",
      }),
      mcpClientSource({
        createOnly: true,
      }),
      Catalog.copy(
        "templates/chat-mcp/src/McpPreparation.ts",
        Catalog.targetPath("src/mcp/McpPreparation.ts"),
        {
          createOnly: true,
        },
      ),
      Catalog.mergeLayer(Catalog.targetPath(`src/${runtime}`), {
        into:
          kind === "server"
            ? "ChatRuntimeDependencies"
            : "TerminalChatDependencies",
        from: importPath,
        name: "McpClientLayer",
      }),
    ],
  });

  const Telemetry = Catalog.module(`${connection}-telemetry`, {
    title: "Chat MCP Telemetry",
    description: "Record connection and preparation outcomes for Chat MCP",
    supportedRuntimes: ["bun", "node", "deno"],
    on: [kind],
    dependencies: [
      Catalog.requiresModule(Connection),
      Catalog.requiresModule(McpTelemetryWiring),
    ],
    contributions: [
      mcpClientSource(),
      Catalog.copy(
        "templates/chat-mcp/src/McpPreparation.observed.ts",
        Catalog.targetPath("src/mcp/McpPreparation.ts"),
      ),
    ],
  });

  const capability = ({
    id,
    title,
    description,
    maker,
    file,
  }: (typeof capabilities)[number]) =>
    Catalog.module<ReadonlyArray<Catalog.Edit>>(`${connection}-${id}`, {
      title,
      description,
      supportedRuntimes: ["bun", "node", "deno"],
      on: [kind],
      dependencies: [
        (id === "prompts" ? promptGuides[kind] : capabilityGuides[id])
          .dependency,
        Catalog.requiresModule(parent),
        Catalog.requiresModule(Connection),
        ...(id === "resources"
          ? [
              Catalog.requiresModule(Domain.McpResources, {
                on: Targets.Package.named("domain"),
              }),
            ]
          : []),
        ...(id === "prompts"
          ? [
              Catalog.requiresModule(
                kind === "server"
                  ? Domain.ChatMcpPrompts
                  : Domain.ChatMcpOptions,
                {
                  on: Targets.Package.named("domain"),
                },
              ),
            ]
          : []),
      ],
      contributions: [
        ...(id === "resources"
          ? [
              Catalog.envExample("MCP_RESOURCE_URIS", {
                group: "MCP",
                value: `'["stack-effect://primer"]'`,
              }),
            ]
          : []),
        Catalog.copy(
          `templates/chat-mcp/src/${file}`,
          Catalog.targetPath(`src/mcp/${file}`),
        ),
        {
          _tag: "ts-object-field",
          path: Catalog.targetPath(`src/${runtime}`),
          targetVariable: driver,
          functionName: "Effect.all",
          field: id === "prompts" ? "prompt" : id,
          value: maker,
          import: {
            moduleSpecifier: `../mcp/${file.replace(".ts", "")}`,
            namedImports: [maker],
          },
        },
        ...(id === "tools"
          ? [
              {
                _tag: "ts-object-field" as const,
                path: Catalog.targetPath(`src/${runtime}`),
                targetVariable: driver,
                functionName: `${ai}.stream`,
                field: "toolkit",
                value: `yield* turn.tools(${ai}.toolkit)`,
                import: {
                  moduleSpecifier: "../mcp/McpTools",
                  namedImports: [maker],
                },
              },
            ]
          : [
              {
                _tag: "ts-object-field" as const,
                path: Catalog.targetPath(`src/${runtime}`),
                targetVariable: driver,
                functionName: "chatPrompt",
                field: id === "prompts" ? "prompt" : "resources",
                value:
                  id === "prompts"
                    ? "yield* turn.prompt(options.prompt)"
                    : "yield* turn.resources.read",
                import: {
                  moduleSpecifier: `../mcp/${file.replace(".ts", "")}`,
                  namedImports: [maker],
                },
              },
            ]),
        ...(id === "tools"
          ? []
          : [
              {
                _tag: "ts-call-arg" as const,
                path: Catalog.targetPath(`src/${runtime}`),
                targetVariable:
                  kind === "server"
                    ? "ChatRuntimeDependencies"
                    : "TerminalChatDependencies",
                functionName: "Layer.mergeAll",
                argument:
                  id === "resources"
                    ? "McpResources.layer"
                    : "McpPrompts.layer",
                import: {
                  moduleSpecifier: `../mcp/${file.replace(".ts", "")}`,
                  namedImports: [
                    id === "resources" ? "McpResources" : "McpPrompts",
                  ],
                },
              },
            ]),
        ...(id === "prompts"
          ? [
              {
                _tag: "ts-call-arg" as const,
                path: Catalog.targetPath(`src/${runtime}`),
                targetVariable: "ChatTurnOptionKeys",
                functionName: "chatTurnOptionKeys",
                argument: '"prompt"',
                import: {
                  moduleSpecifier: `../mcp/McpPrompts`,
                  namedImports: [maker],
                },
              },
            ]
          : []),
        ...(id === "prompts"
          ? kind === "cli"
            ? [
                Catalog.copy(
                  "templates/chat-mcp/src/McpPromptOptions.ts",
                  Catalog.targetPath("src/mcp/McpPromptOptions.ts"),
                ),
                Catalog.copy(
                  "templates/chat-mcp/src/McpPromptCommands.ts",
                  Catalog.targetPath("src/mcp/McpPromptCommands.ts"),
                ),
                {
                  _tag: "ts-call-arg" as const,
                  path: Catalog.targetPath(
                    "src/chat/ChatCommandConfiguration.ts",
                  ),
                  targetVariable: "ChatCommandDependencies",
                  functionName: "Layer.mergeAll",
                  argument: "McpPrompts.layer",
                  import: {
                    moduleSpecifier: "../mcp/McpPrompts",
                    namedImports: ["McpPrompts"],
                  },
                },
                {
                  _tag: "ts-call-arg" as const,
                  path: Catalog.targetPath(
                    "src/chat/ChatCommandConfiguration.ts",
                  ),
                  targetVariable: "ChatCommandConfiguration",
                  functionName: "pipe",
                  argument: "withMcpPromptCommands",
                  import: {
                    moduleSpecifier: "../mcp/McpPromptCommands",
                    namedImports: ["withMcpPromptCommands"],
                  },
                },
              ]
            : [
                Catalog.copy(
                  "templates/chat-mcp/src/rpc/Prompt.ts",
                  Catalog.targetPath("src/rpc/Prompt.ts"),
                ),
                Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
                  into: "AllRouters",
                  from: "./rpc/Prompt",
                  name: "PromptRpcRoutes",
                }),
              ]
          : []),
      ],
    });

  const [tools, resources, prompts] = capabilities;
  const Tools = capability(tools);
  const Resources = capability(resources);
  const Prompts = capability(prompts);

  return Effect.gen(function* () {
    yield* Connection;
    yield* Telemetry;
    yield* Tools;
    yield* Resources;
    yield* Prompts;
  });
};

const serverChat = chatConnection("server");
const cliChat = chatConnection("cli");

export const chatMcpModules = Effect.gen(function* () {
  yield* McpObserver;
  yield* McpTelemetryWiring;
  yield* ConnectionGuide;
  yield* ToolsGuide;
  yield* ResourcesGuide;
  yield* CliPromptsGuide;
  yield* ServerPromptsGuide;
  yield* serverChat;
  yield* cliChat;
});
