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

Use `order: "declaration"` to preserve the order of a published catalog. Pass `previousContents: Catalog.template(path)` and `conflictOnModify: true` to `Catalog.copy` to update an earlier template while protecting user edits.

The generated registry starter now uses `Catalog.define`. Re-adding a registry keeps your existing entry, scripts and templates. Use `Catalog.packageName` in a file to insert the package name chosen by the person creating the project.

Mirror a template directory into the selected target with `Catalog.copyAll`, or select files in order with `Catalog.copyFiles`. Both accept the same overwrite options as `Catalog.copy`.

Use `Catalog.packageJson()` to edit the selected target’s manifest and `pkg.workspace(name)` to add a local dependency using the project’s package manager.

Choose a dependency name, script command or other inline text with `Catalog.byRuntime({ bun, node, deno })`. Set a runtime to `null` to omit its text.

Pass a reusable `{ id, options }` definition to `Catalog.module`. Use `Catalog.allRuntimes` for Bun, Node and Deno or `Catalog.bunAndNode` for Bun and Node.

Share a destination and import with `Catalog.typescript`, then use `callArgument` or `objectField` to edit a call. Use `Catalog.jsxSlot` to insert a component or custom markup at a JSX slot.
