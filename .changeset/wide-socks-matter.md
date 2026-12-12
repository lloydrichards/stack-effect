---
"stack-effect": minor
"@stack-effect/author": minor
"@stack-effect/docs": minor
---

The project guide index links to the guides installed in your workspace. Database modules add their migration and health checks to `.docs/development/database.md`. Chat MCP and workshop modules share `mcp.md`, and Alchemy modules share `deploying.md` in the same directory. Adding another module keeps your edits to the index and existing sections.

Labs modules now share guides for GraphQL, cluster counters, receipt workflows, and webhooks. Each guide includes the sections your project uses. Existing app-local guides stay in place when you run `stack-effect add`.

Catalog authors can declare a `markdown-index` to list guides by their paths. Publish the matching CLI and author package before serving a catalog that declares `contribution:markdown-index`.
