---
"stack-effect": minor
"@stack-effect/author": minor
---

Catalog modules can use `tsconfig-effect-unstable-apis` to add the Effect APIs they use to `allowedUnstableApis` in generated TypeScript 7 projects. Stack Effect keeps existing entries and removes duplicates.

The updated hosted catalogs require Stack Effect 0.26.0. To publish a catalog that uses this contribution, build it with `@stack-effect/author` 0.11.0 and use it with Stack Effect 0.26.0 or later.

New catalog registry starters use these package versions by default.
