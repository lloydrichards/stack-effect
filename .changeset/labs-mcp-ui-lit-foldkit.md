---
"stack-effect": minor
---

Add Lit and Foldkit renderers for the Labs MCP UI target, each with a Cluster Counter Form view. Both reuse the React page's host connection and theme.

```sh
stack-effect create counter-app --catalog official --catalog labs \
  --target mcp-ui/:mcp-ui-lit,mcp-ui-lit-counter
```
