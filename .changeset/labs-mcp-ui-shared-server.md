---
"stack-effect": minor
---

Serve every Labs MCP UI from one MCP server. Each connected UI gets its own `ui://stack-effect/<package>` page, and Recipe Builder no longer adds `server-mcp-2` for a second UI. A server-to-UI `view` binding is now rejected because the server takes every connected UI; Recipe Builder turns one in an older shared recipe into the UI's server binding.

```sh
stack-effect create my-app --catalog official --catalog labs \
  --target mcp-ui/dashboard:mcp-ui-react,mcp-ui-react-counter \
  --target mcp-ui/reports:mcp-ui-lit
```
