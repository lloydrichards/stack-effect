---
"stack-effect": minor
---

Add Workshop Tools to a generated MCP server to share a schedule in the attendee's time zone and serve a Markdown handout while the file is present. From the server directory, run the generated client with a time zone such as `bun run workshop:schedule Europe/Zurich`.

Set `MCP_MAX_SESSIONS` on a generated MCP server to cap the number of stateful HTTP sessions. [#551](https://github.com/lloydrichards/stack-effect/issues/551)
