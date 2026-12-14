---
"@stack-effect/author": minor
---

Publish a catalog from an Effect entry. Yield a target or module to register it, and use `Catalog.copy` or `Catalog.file` to contribute files. Existing definition groups can migrate one at a time with `Catalog.include`.

```ts
export default Catalog.define("my-catalog", {}, Effect.gen(function* () {
  yield* App
  yield* Greeting
})).pipe(Effect.provide(Catalog.BuildRoot.layer(".")))
```
