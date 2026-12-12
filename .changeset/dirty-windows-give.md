---
"stack-effect": minor
"@stack-effect/author": minor
"@stack-effect/docs": minor
---

`init` and `add` collect the settings for each app or database package in its own `.env.example`. Copy the example to `.env` for local development. Adding a module appends its missing keys and preserves your comments, values, and private `.env`.

Catalog authors can use `envExample(name, comment, value?)` to contribute a setting. Omit the value to generate a commented placeholder. Publish the matching CLI before serving catalogs that require `contribution:env-example`.
