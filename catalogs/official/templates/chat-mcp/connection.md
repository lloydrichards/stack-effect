## Connect a chat app to an MCP server

In the environment that starts the chat app, set `MCP_SERVER_URL` to the server's Streamable HTTP endpoint. For a local Stack Effect MCP server, use `http://localhost:9009/mcp`. Start the server from its package directory with `{{stack:runCommand}} dev`. Set the chat app's model credential (`ANTHROPIC_API_KEY` for the generated Anthropic client) before asking the model a question.

If the server requires a bearer token, set `MCP_AUTH_TOKEN` in the chat app. The client uses protocol version `2026-07-28` by default. Set `MCP_PROTOCOL_VERSION=2025-11-25` for a server that requires the older version. Each chat app owns its connection in `src/mcp/McpClient.ts`.
