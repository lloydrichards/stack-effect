## Give chat a text resource

List resources on the remote MCP server. In the chat app that has `src/mcp/McpResources.ts`, set `MCP_RESOURCE_URIS` to a nonempty JSON array of the text resource URIs you want to read. This example selects the Stack Effect primer on a server that publishes it.

```sh
export MCP_RESOURCE_URIS='["stack-effect://primer"]'
```

Start the chat app with this setting and ask about the resource. The app reads the selected URIs before each generation and supplies their text and source URIs as user messages. A failed read or binary resource produces a chat error.
