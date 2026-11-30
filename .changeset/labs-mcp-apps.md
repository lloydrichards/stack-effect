---
"stack-effect": minor
---

The labs catalog can build MCP Apps. Add `client-react-counter-mcp-app` to a `client-react/mcp-app` target to get a React page that MCP hosts render beside the `increment_counter` tool, served by the MCP server as `ui://stack-effect/app`:

```sh
stack-effect add --target client-react/mcp-app:client-react-counter-mcp-app
```

The React cluster counter form now increments through `incrementCounterAtom`, so the web client and the MCP App reuse the same form.
