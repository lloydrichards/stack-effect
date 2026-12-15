---
"@stack-effect/author": minor
---

Define and publish a Stack Effect catalog in TypeScript with `Catalog.define`. Declare targets, attach modules, and describe the files and edits they contribute. Yield the declarations you want to publish from an Effect program.

This `registry.ts` defines a workspace, an app target, and a Greeting module that adds `hello.ts` to the selected app.

```ts
import * as Catalog from "@stack-effect/author"
import { Effect } from "effect"

const App = Catalog.target({
  kind: "app",
  title: "App",
  description: "A console application",
})

const Greeting = Catalog.module("app-greeting", {
  title: "Greeting",
  description: "Print a greeting",
  on: [App],
  contributions: [
    Catalog.file(Catalog.targetPath("hello.ts"), 'console.log("Hello!")\n'),
  ],
})

export default Catalog.define(
  "greetings",
  {},
  Effect.gen(function* () {
    yield* Catalog.target({
      kind: "workspace",
      title: "Workspace",
      description: "The project root",
      visibility: "internal",
    })
    yield* App
    yield* Greeting
  }),
).pipe(Effect.provide(Catalog.BuildRoot.layer(".")))
```

Install the author package and its Effect peer in your catalog project, then build the entry into v1 catalog JSON.

```sh
npm install @stack-effect/author@0.15.0 effect@4.2.0
npx stack-effect@0.30.0 catalog build registry.ts > catalog.json
```

The [catalog publishing walkthrough](https://stack-effect.lloydrichards.dev/author/publish) shows how to host the JSON and preview a generated project in the CLI or Recipe Builder.

The generated registry starter uses `Catalog.define` and preserves your entry, scripts, and templates when you re-add it. Existing catalogs can adopt the new API one definition group at a time with `Catalog.include`. Pass `order: "declaration"` to keep targets and modules in registration order.

The authoring helpers cover common scaffold edits.

- Copy a directory with `Catalog.copyAll` or a list of files with `Catalog.copyFiles`. Use `previousContents: Catalog.template(path)` with `conflictOnModify: true` to update an earlier template and protect user edits.
- Edit the selected target’s manifest with `Catalog.packageJson()` and add a local dependency with `pkg.workspace(name)`. Use `Catalog.packageName` to inject the name selected during scaffolding and `Catalog.byRuntime` to choose text for Bun, Node, or Deno.
- Share module options through a reusable `{ id, options }` definition and declare supported runtimes with `Catalog.allRuntimes` or `Catalog.bunAndNode`.
- Use `Catalog.typescript` to share an import and destination across call and object edits. Use `Catalog.jsxSlot` to insert a component or markup at a named JSX slot.
