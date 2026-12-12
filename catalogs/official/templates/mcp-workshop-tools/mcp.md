## Request the workshop schedule and handout

From the MCP server directory, run `{{stack:runCommand}} dev`. In a second terminal in the same directory, request the schedule for your time zone.

```sh
{{stack:runCommand}} workshop:schedule Europe/Zurich
```

The client answers the server's time-zone form and prints the agenda in Zurich time. Omit the argument to decline the form. Set `MCP_URL` if the server listens at a different address. The client implementation is in `src/clients/WorkshopSchedule.ts`.

Call `get_workshop_handout` with `{}` from an MCP client. The result contains an embedded Markdown resource. Edit `workshop/handout.md` in the MCP server to change its content. Moving the file removes the tool from discovery until you restore it. The server registers the schedule with `McpServer.toolkit` and the handout with `McpServer.toolSource` in `src/tools/WorkshopTools.ts`.

If you call a tool without a success schema, check `isError` before reading its content. Decode `result._meta?.[McpSchema.TOOL_ERROR_META_KEY]` with `McpSchema.ToolErrorInfo` when the metadata is present. An invalid elicitation response can also return JSON-RPC error `-32602`.
