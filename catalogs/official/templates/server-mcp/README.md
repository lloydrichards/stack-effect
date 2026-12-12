# {{stack:packageName}}

Effect MCP server for tools, resources, prompts, and agent skills.

See the [project README]({{stack:projectRoot}}/README.md) for installation and workspace commands. Run from this directory:

```sh
{{stack:runCommand}} dev:watch
```

Connect an MCP client to `http://localhost:9009/mcp`. `src/index.ts` composes the server and selected handlers.

Run `{{stack:runCommand}} build` to build the server or `{{stack:runCommand}} type-check` to check TypeScript.

## Limit stateful sessions

Set `MCP_MAX_SESSIONS` to a positive safe integer to limit sessions for stateful clients. Effect uses a default of 10,000 when the variable is unset. At capacity, a new initialization evicts the least recently used idle session. A later request with that session ID receives HTTP 404 and must initialize again.

In-flight requests retain their sessions until their responses finish. The server can exceed the limit temporarily while all sessions are active. The `2026-07-28` protocol is sessionless.

{{stack:#if module=mcp-workshop-tools}}
See the [MCP guide]({{stack:projectRoot}}/.docs/development/mcp.md) to request the workshop schedule and handout.
{{stack:/if}}
