---
"stack-effect": minor
---

Scaffold MCP Apps from Labs with React, Lit, or Foldkit. The hosted Labs catalog now requires Stack Effect 0.24.0 or later. Several UI targets can share one MCP server, with a separate `ui://stack-effect/<package>` page for each. Add Cluster Counter Form to give the `increment_counter` tool an interactive view. Each server can host one Counter view.

```sh
stack-effect create counter-app --catalog official --catalog labs \
  --target mcp-ui/dashboard:mcp-ui-lit,mcp-ui-lit-counter \
  --target mcp-ui/reports:mcp-ui-foldkit
```

Older CLI recipes must move a server-side `view` binding to the UI's `server` role. Recipe Builder updates older share links when you open them. See [MCP UI setup and migration](https://stack-effect.lloydrichards.dev/catalog-registry#scaffold-an-mcp-ui) for the generated server changes.
