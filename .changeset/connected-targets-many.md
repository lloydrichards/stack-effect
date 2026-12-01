---
"stack-effect": minor
"@stack-effect/author": minor
---

Let a catalog module serve every target connected to it. A `required-target` dependency with `fromModule` can set `cardinality: "many"`, and a module contribution with `forEach: <role>` repeats once per connected target, with `{{stack:connectionIdentifier}}` and `{{stack:dependencyPackage=<module>/<role>}}` naming the current one. Catalogs that use them declare `dependency:connected-target:many` and `contribution:for-each`, so older CLIs reject them.

```ts
{ _tag: "required-target", identity: { kind: "mcp-ui", name: "" }, role: "view",
  fromModule: "mcp-ui-connect", cardinality: "many" }

{ _tag: "file", forEach: "view",
  path: "{{stack:targetPath}}/src/apps/{{stack:connectionIdentifier}}View.ts",
  contents: "… {{stack:dependencyPackage=server-mcp-app-view/view}} …" }
```
