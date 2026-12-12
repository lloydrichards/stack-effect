---
"stack-effect": minor
"@stack-effect/author": minor
"@stack-effect/docs": minor
---

The project guide index links to the guides installed in your workspace. Selecting SQLite, Postgres, or Worker D1 adds its migration and health checks to `.docs/development/database.md`.

Catalog authors can declare a `markdown-index` to list guides by their paths. Publish the matching CLI and author package before serving a catalog that declares `contribution:markdown-index`.
