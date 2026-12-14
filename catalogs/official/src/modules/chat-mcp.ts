import {
  defineModules,
  envExample,
  type ModuleInput,
} from "@stack-effect/author/Define";
import { templates } from "@stack-effect/author/Template";
import { mcp, workspaceGuide } from "../workspaceGuides";

const template = templates(new URL("../../templates/", import.meta.url));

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

const mcpTelemetryWiring = "chat-mcp-telemetry-wiring";
const mcpObserver = "package-observability-chat-mcp";

const mcpClientSource = {
  _tag: "file" as const,
  path: "{{stack:targetPath}}/src/mcp/McpClient.ts",
  contents: template("./chat-mcp/src/McpClient.ts"),
};

export const chatMcpModules = defineModules(import.meta.url, [
  {
    id: mcpObserver,
    title: "MCP Chat Preparation Observer",
    description:
      "Shared instrumentation for MCP operations that prepare chat turns",
    visibility: "internal",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [
      {
        _tag: "identity",
        identity: { kind: "package", name: "observability" },
      },
    ],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/Mcp.ts",
        contents: template("./package-observability-chat-mcp/src/Mcp.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./Mcp",
        value: "./src/Mcp.ts",
      },
    ],
  },
  {
    id: mcpTelemetryWiring,
    title: "Chat MCP Observer Dependency",
    description: "Connects chat MCP operations to the shared observer",
    visibility: "internal",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [
      { _tag: "kind", kind: "server" },
      { _tag: "kind", kind: "cli" },
    ],
    dependencies: [
      {
        _tag: "required-module",
        target: { kind: "package", name: "observability" },
        moduleId: mcpObserver,
      },
    ],
    contributions: [
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/observability",
        value: "{{stack:workspaceDependency}}",
      },
    ],
  },
  connectionGuide.module,
  ...Object.values(capabilityGuides).map(({ module }) => module),
  ...Object.values(promptGuides).map(({ module }) => module),
  ...(["server", "cli"] as const).flatMap((kind) => {
    const parent = kind === "server" ? "server-chat-rpc" : "cli-chat-driver";

    const runtime =
      kind === "server" ? "runtime/ChatRuntime.ts" : "chat/ChatDriver.ts";

    const driver = kind === "server" ? "makeChatRuntime" : "makeGenerate";
    const ai = kind === "server" ? "ai" : "turn.ai";
    const importPath = "../mcp/McpClient";
    const connection = `${kind}-chat-mcp`;

    return [
      {
        id: connection,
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
        supportedOn: [{ _tag: "kind", kind }],
        dependencies: [
          connectionGuide.dependency,
          { _tag: "required-module", target: "self", moduleId: parent },
        ],
        contributions: [
          envExample("MCP_SERVER_URL", {
            group: "MCP",
            value: "http://localhost:9009/mcp",
          }),
          envExample("MCP_AUTH_TOKEN", {
            group: "MCP",
            value: "<SECRET-KEY>",
            commented: true,
          }),
          envExample("MCP_PROTOCOL_VERSION", {
            group: "MCP",
            value: "2026-07-28",
          }),
          { ...mcpClientSource, createOnly: true },
          {
            _tag: "file",
            path: "{{stack:targetPath}}/src/mcp/McpPreparation.ts",
            contents: template("./chat-mcp/src/McpPreparation.ts"),
            createOnly: true,
          },
          {
            _tag: "ts-call-arg" as const,
            path: `{{stack:targetPath}}/src/${runtime}`,
            targetVariable:
              kind === "server"
                ? "ChatRuntimeDependencies"
                : "TerminalChatDependencies",
            functionName: "Layer.mergeAll",
            argument: "McpClientLayer",
            import: {
              moduleSpecifier: importPath,
              namedImports: ["McpClientLayer"],
            },
          },
        ],
      },
      {
        id: `${connection}-telemetry`,
        title: "Chat MCP Telemetry",
        description: "Record connection and preparation outcomes for Chat MCP",
        supportedRuntimes: ["bun", "node", "deno"],
        supportedOn: [{ _tag: "kind", kind }],
        dependencies: [
          { _tag: "required-module", target: "self", moduleId: connection },
          {
            _tag: "required-module",
            target: "self",
            moduleId: mcpTelemetryWiring,
          },
        ],
        contributions: [
          mcpClientSource,
          {
            _tag: "file",
            path: "{{stack:targetPath}}/src/mcp/McpPreparation.ts",
            contents: template("./chat-mcp/src/McpPreparation.observed.ts"),
          },
        ],
      },
      ...capabilities.map(
        ({ id, title, description, maker, file }): ModuleInput => ({
          id: `${connection}-${id}`,
          title,
          description,
          supportedRuntimes: ["bun", "node", "deno"],
          supportedOn: [{ _tag: "kind", kind }],
          dependencies: [
            (id === "prompts" ? promptGuides[kind] : capabilityGuides[id])
              .dependency,
            { _tag: "required-module", target: "self", moduleId: parent },
            { _tag: "required-module", target: "self", moduleId: connection },
            ...(id === "resources"
              ? [
                  {
                    _tag: "required-module" as const,
                    target: { kind: "package", name: "domain" },
                    moduleId: "domain-mcp-resources",
                  },
                ]
              : []),
            ...(id === "prompts"
              ? [
                  {
                    _tag: "required-module" as const,
                    target: { kind: "package", name: "domain" },
                    moduleId:
                      kind === "server"
                        ? "domain-chat-mcp-prompts"
                        : "domain-chat-mcp-options",
                  },
                ]
              : []),
          ],
          contributions: [
            ...(id === "resources"
              ? [
                  envExample("MCP_RESOURCE_URIS", {
                    group: "MCP",
                    value: `'["stack-effect://primer"]'`,
                  }),
                ]
              : []),
            {
              _tag: "file",
              path: `{{stack:targetPath}}/src/mcp/${file}`,
              contents: template(`./chat-mcp/src/${file}`),
            },
            {
              _tag: "ts-object-field",
              path: `{{stack:targetPath}}/src/${runtime}`,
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
                    path: `{{stack:targetPath}}/src/${runtime}`,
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
                    path: `{{stack:targetPath}}/src/${runtime}`,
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
                    path: `{{stack:targetPath}}/src/${runtime}`,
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
                    path: `{{stack:targetPath}}/src/${runtime}`,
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
                    {
                      _tag: "file" as const,
                      path: "{{stack:targetPath}}/src/mcp/McpPromptOptions.ts",
                      contents: template("./chat-mcp/src/McpPromptOptions.ts"),
                    },
                    {
                      _tag: "file" as const,
                      path: "{{stack:targetPath}}/src/mcp/McpPromptCommands.ts",
                      contents: template("./chat-mcp/src/McpPromptCommands.ts"),
                    },
                    {
                      _tag: "ts-call-arg" as const,
                      path: "{{stack:targetPath}}/src/chat/ChatCommandConfiguration.ts",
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
                      path: "{{stack:targetPath}}/src/chat/ChatCommandConfiguration.ts",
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
                    {
                      _tag: "file" as const,
                      path: "{{stack:targetPath}}/src/rpc/Prompt.ts",
                      contents: template("./chat-mcp/src/rpc/Prompt.ts"),
                    },
                    {
                      _tag: "ts-call-arg" as const,
                      path: "{{stack:targetPath}}/src/index.ts",
                      targetVariable: "AllRouters",
                      functionName: "Layer.mergeAll",
                      argument: "PromptRpcRoutes",
                      import: {
                        moduleSpecifier: "./rpc/Prompt",
                        namedImports: ["PromptRpcRoutes"],
                      },
                    },
                  ]
              : []),
          ],
        }),
      ),
    ] satisfies ReadonlyArray<ModuleInput>;
  }),
]);
