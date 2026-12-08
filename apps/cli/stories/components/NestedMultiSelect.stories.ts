import { terminalFor } from "@effect-boxes/storybook/test";
import { NestedMultiSelect, type NestedModuleNode } from "@repo/tui";
import preview from "../../.storybook/preview";

const choices: ReadonlyArray<NestedModuleNode<string>> = [
  {
    id: "server-chat-rpc",
    title: "AI Chat Handler",
    value: "server-chat-rpc",
    children: [
      {
        requirement: "required",
        node: {
          id: "domain-chat-contracts",
          title: "AI Chat Contracts",
          value: "domain-chat-contracts",
        },
      },
      {
        requirement: "required",
        node: {
          id: "package-ai-chat-service",
          title: "AI Chat Service",
          value: "package-ai-chat-service",
        },
      },
      {
        requirement: "optional",
        node: {
          id: "server-chat-mcp",
          title: "MCP Connection for Chat",
          value: "server-chat-mcp",
        },
      },
    ],
  },
  {
    id: "server-ws-presence",
    title: "WebSocket Presence Handler",
    value: "server-ws-presence",
  },
];

const meta = preview.meta({
  args: {
    message: 'Which modules do you want to add to "server/api"?',
    choices,
  },
  parameters: { terminal: { columns: 80, rows: 14 } },
  render: NestedMultiSelect<string>,
});

export const ChooseModules = meta.story({});

export const EditModuleDependencies = meta.story({
  args: {
    message: 'Select modules for "server/api":',
    initialSelected: [
      "server-chat-rpc",
      "domain-chat-contracts",
      "package-ai-chat-service",
    ],
  },
});

export const ToggleModuleDependencies = meta.story({
  tags: ["!dev", "!manifest"],
  parameters: { terminal: { columns: 100 } },
  play: async (context) => {
    const terminal = await terminalFor(context);
    await terminal.expectText(/⏵ ▶ AI Chat Handler/);
    await terminal.press(" ");
    await terminal.expectText(/◼ AI Chat Contracts/);
    await terminal.press("{ArrowDown} ");
    await terminal.press("{ArrowDown}{ArrowDown} ");
    await terminal.expectText(/◼ MCP Connection for Chat/);
    await terminal.press("{Enter}");
    await terminal.expectText(
      /✔[^?]*\?\s*AI Chat Handler,\s*AI Chat Contracts,[\s\S]*MCP Connection for Chat/,
    );
  },
});
