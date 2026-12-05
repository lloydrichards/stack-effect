# Publish MCP tools

Register an Effect toolkit in `McpCapabilities` with `McpServer.toolkit`. Use `Schema.String` for plain text, and use a structured success schema when callers need typed data. Date and Time returns structured data. Math returns a text block. A tool can add model-facing text with `toModelOutput` and keep its structured success payload.

## Handle tool errors

When you call `McpClient.callTool` without a success `schema`, inspect `isError` before reading the content. Decode Effect's error classification from `_meta` when present.

```ts
const info = Schema.decodeUnknownOption(McpSchema.ToolErrorInfo)(
  result._meta?.[McpSchema.TOOL_ERROR_META_KEY],
);
```

`failure` identifies a declared tool error and can include its schema tag. `invalidInput` identifies a parameter error. The client can also receive a JSON-RPC invalid-params error with code `-32602`, for example when an elicitation continuation is invalid. `internal` identifies a server error. Effect returns generic text for an undeclared toolkit failure, including in `failureMode: "return"`. Use the declared failure schema to decode a tool-specific result where the tool returns one. Clients should also handle errors that arrive without Effect metadata.

## Run Workshop Tools

From the MCP server directory, start the server with your package manager's `dev` script. In a second terminal in the same directory, run the direct Effect MCP client.

```sh
{{stack:runCommand}} workshop:schedule Europe/Zurich
```

The client receives the server's time-zone form, sends the keyed answer, and prints the agenda in Zurich time. Use `UTC` or `America/New_York` to see another time zone. Omit the argument to decline the form. Set `MCP_URL` if the server uses a different address.

`src/clients/WorkshopSchedule.ts` shows how to advertise form support and pass the response and request state back to the tool.

## Serve the workshop handout

List tools with an MCP client and call `get_workshop_handout` with empty arguments. The result contains an embedded `text/markdown` resource from `workshop/handout.md`.

Rename the file while the server runs. The next tool list omits `get_workshop_handout`, and a call using its old name fails. Restore the file to publish the tool again.

`src/tools/WorkshopTools.ts` registers the agenda through `McpServer.toolkit` and the handout through `McpServer.toolSource`. Discovery and dispatch read the same file on each request.
