---
"stack-effect": minor
"@stack-effect/author": minor
"@stack-effect/docs": minor
---

`init` and `add` generate a `.env.example` with settings grouped by feature, placeholders for required secrets, and commented optional overrides. Later adds fill in missing keys while preserving your comments, values, and private `.env`.

When a module needs environment settings, `add` updates recognized Node and Deno scripts to load `.env` and reports a conflict for customized scripts.

Catalog authors can use `envExample(name, { group, value, comment })` to group settings. Grouped examples require a CLI with `contribution:env-example-group` support.
