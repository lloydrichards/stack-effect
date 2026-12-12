## Call a remote tool from chat

List tools on the remote MCP server and ask the chat app to perform a task that uses one. The model sees remote tools with the `mcp__` prefix alongside its local tools. For example, a remote `calculate` tool appears as `mcp__calculate`.

The app discovers tools for each generation. If a remote name collides with a local name, chat reports an error before calling the model. To change which tools the model can call, edit the app's `src/mcp/McpTools.ts`.
