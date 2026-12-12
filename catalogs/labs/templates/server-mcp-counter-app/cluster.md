## Increment a counter from an MCP app

1. Start the counter API. From the MCP UI directory, run `{{stack:runCommand}} build` to build the page the MCP server serves.
2. From the MCP server directory, run `{{stack:runCommand}} dev`. Set `COUNTER_API_URL` before starting it if the counter API uses a URL other than `http://localhost:9000`.
3. Connect an MCP Apps host to `http://localhost:9009/mcp` and call `increment_counter` with `{"id":"mcp-demo"}`. A new ID returns a count of `1`. Increment the same ID in the app to see the count reach `2`.
