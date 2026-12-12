## Try the workshop briefing

From the MCP server directory, run `{{stack:runCommand}} dev`. Connect an MCP client to `http://localhost:9009/mcp`. Request the `briefing` prompt with `{"name":"Ada"}`, read `stack-effect://primer`, and call `calculate` with `{"expression":"6 * 7"}`. The primer gives the workshop quantities and the calculator returns 42.

To run the same task through a chat app, select remote prompts, resources, and tools on that app. Set `MCP_RESOURCE_URIS='["stack-effect://primer"]'` in its environment. Select the `briefing` prompt for a chat turn. The model uses the supplied context and tools to write the briefing.
