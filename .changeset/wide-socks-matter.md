---
"stack-effect": minor
"@stack-effect/author": minor
"@stack-effect/docs": minor
---

The project guide at `.docs/README.md` links to the instructions for your installed modules. Official modules share guides for databases, MCP, and Alchemy. Labs modules share guides for GraphQL, cluster counters, receipt workflows, and webhooks. Adding a module preserves your edits and keeps existing app-local guides in place. The index uses plain Markdown links and lists project commands in a single table.

Catalog authors can declare a `markdown-index` to link to guides by path. Catalogs that declare it need a CLI with `contribution:markdown-index` support.
