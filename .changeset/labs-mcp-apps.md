---
"stack-effect": minor
---

Add an MCP UI target in the Labs catalog. Choose React to scaffold the page and connect it to an MCP server. Add Cluster Counter Form to give the `increment_counter` tool an interactive view on that server.

```sh
stack-effect create counter-app --catalog official \
  --catalog labs=https://stack-effect.lloydrichards.dev/registry/v1/labs.json \
  --target mcp-ui/:mcp-ui-react,mcp-ui-react-counter
```
