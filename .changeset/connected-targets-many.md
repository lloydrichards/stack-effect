---
"stack-effect": minor
"@stack-effect/author": minor
---

Catalog modules can repeat a contribution for every target connected through a named role. Set `cardinality: "many"` on a `required-target` dependency with `fromModule`, then set `forEach` on the contribution. Within each repetition, `connectionIdentifier` and `dependencyPackage` resolve to the current connection.

Catalogs using these fields require a CLI that supports `dependency:connected-target:many` and `contribution:for-each`. See [Repeat a contribution for each connected target](https://stack-effect.lloydrichards.dev/publish-catalog-registry#repeat-a-contribution-for-each-connected-target).
