# @stack-effect/author

Build a v1 [Stack Effect](https://stack-effect.lloydrichards.dev) catalog from TypeScript. Publish the resulting JSON at a URL that the CLI and Recipe Builder can load.

## Build Greeting

Greeting copies a TypeScript file into the app that selects the module. The copy preserves the template token `{{stack:projectName}}` until someone scaffolds a project.

```ts
import * as Catalog from "@stack-effect/author"
import { Effect } from "effect"
import { App, Workspace } from "./src/targets"

const Greeting = Catalog.module("app-greeting", {
  title: "Greeting",
  description: "Print a greeting",
  on: [App],
  contributions: [
    Catalog.copy("templates/hello.ts", Catalog.targetPath("src/hello.ts")),
  ],
})

export default Catalog.define("my-catalog", {}, Effect.gen(function* () {
  yield* Workspace
  yield* App
  yield* Greeting
})).pipe(Effect.provide(Catalog.BuildRoot.layer(".")))
```

`on: [App]` lets users select Greeting on an app. Yielding `Greeting` publishes it. The build reads `templates/hello.ts` relative to the entry directory and the scaffolder writes it under the user's selected app.

Use `buildEntry` with the entry path and a platform layer to get the catalog JSON. See the [complete Greeting entry](test/fixtures/greeting/registry.ts) and its [targets](test/fixtures/greeting/src/targets.ts).

## Package and runtime

The workspace tutorial uses the dependencies installed by `bun install` at the repository root. For a separate project, choose an author package release and install its exact Effect peer version. Match the platform package to Effect. This checkout pins `effect` and `@effect/platform-node` to `4.2.0`.

The CLI supplies `FileSystem` and `Path`. If you call `buildEntry` or `buildCatalog` directly, provide your runtime's platform layer. Keep the shared platform package aligned with Effect. For npm or Bun, add this to `package.json`:

```json
{
  "overrides": { "@effect/platform-node-shared": "4.2.0" }
}
```

For pnpm, set the override in `pnpm-workspace.yaml`:

```yaml
overrides:
  "@effect/platform-node-shared": "4.2.0"
```

## API

The package root re-exports these subpaths. See the [catalog authoring API](https://stack-effect.lloydrichards.dev/reference/catalog-authoring) for options, types, and error fields.

| Subpath | Exports |
| --- | --- |
| `@stack-effect/author/Define` | `define`, `target`, `module`, `include`, `requiresTarget`, `requiresModule`, `forEach`. The definition-group helpers are `defineTargets` and `defineModules`. |
| `@stack-effect/author/Template` | `copy`, `file`, `targetPath`, `readText`, `User`, `when`, `packageJson`, `workspaceDependency`, `mergeLayer`, and the definition-group helper `templates`. |
| `@stack-effect/author/Build` | `buildEntry`, `BuildRoot`, `EntryDirectory`, `BuildCatalogResult`, `CatalogBuildError`, and the definition-group builder `buildCatalog`. |
| `@stack-effect/author/Official` | `external("official")`, `loadOfficialCatalog`, `OFFICIAL_CATALOG_URL`, and `OfficialCatalogUnavailable`. |

A successful build returns `{ document, json, provenance }`. Deploy `json`. Use `provenance` locally to inspect a definition's source and copied templates. A failed build reports located issues through `CatalogBuildError`.

## Compatibility

The package is ESM. The catalog entry loader supports Node 22.18 or later and Bun. Consumers of the v1 JSON can scaffold projects for Bun, Node, or Deno. While the version is below 1.0, a minor release may change the author API.
