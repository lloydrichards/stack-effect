import {
  defineModules,
  envExample,
  type ModuleInput,
} from "@repo/authoring/Define";
import { templates } from "@repo/authoring/Template";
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
    maker: "makeMcpResources",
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

export const chatMcpModules = defineModules(import.meta.url, [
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
        children: capabilities.map(({ id }) => ({
          moduleId: `${connection}-${id}`,
          requirement: "optional" as const,
        })),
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
          {
            _tag: "file",
            path: "{{stack:targetPath}}/src/mcp/McpClient.ts",
            contents: template("./chat-mcp/src/McpClient.ts"),
          },
          {
            _tag: "file",
            path: "{{stack:targetPath}}/src/mcp/McpPreparation.ts",
            contents: template("./chat-mcp/src/McpPreparation.ts"),
            when: "telemetryEnabled",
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
                        : "yield* turn.resources()",
                    import: {
                      moduleSpecifier: `../mcp/${file.replace(".ts", "")}`,
                      namedImports: [maker],
                    },
                  },
                ]),
            ...(id === "prompts"
              ? [
                  {
                    _tag: "ts-call-arg" as const,
                    path: `{{stack:targetPath}}/src/${runtime}`,
                    targetVariable:
                      kind === "server"
                        ? "ChatRuntimeDependencies"
                        : "TerminalChatDependencies",
                    functionName: "Layer.mergeAll",
                    argument: "McpPrompts.layer",
                    import: {
                      moduleSpecifier: `../mcp/McpPrompts`,
                      namedImports: ["McpPrompts"],
                    },
                  },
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
