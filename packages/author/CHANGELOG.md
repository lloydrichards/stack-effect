# @stack-effect/author

## 0.15.1

### Patch Changes

- 13b19cc: Generated projects and catalog authors now use Effect 4.2.2. Upgrade your Effect packages and `@effect/platform-node-shared` override together. If Bun keeps a second copy of Effect under Foldkit, regenerate the lockfile with a clean install.

## 0.15.0

### Minor Changes

- 37a8360: Define and publish a Stack Effect catalog in TypeScript with `Catalog.define`. Declare targets, attach modules, and describe the files and edits they contribute. Yield the declarations you want to publish from an Effect program.
  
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

## 0.14.0

### Minor Changes

- a5b1db9: Set `createOnly: true` on a `file` contribution to seed a missing file and preserve the installed file on later adds. Catalogs that use this option require Stack Effect CLI 0.29.0 or later.

## 0.13.0

### Minor Changes

- 8e214fd: `init` and `add` generate a `.env.example` with settings grouped by feature, placeholders for required secrets, and commented optional overrides. Later adds fill in missing keys while preserving your comments, values, and private `.env`.
  
  When a module needs environment settings, `add` updates recognized Node and Deno scripts to load `.env` and reports a conflict for customized scripts.
  
  Catalog authors can use `envExample(name, { group, value, comment })` to group settings. Grouped examples require a CLI with `contribution:env-example-group` support.
- f4e0ea0: The project guide at `.docs/README.md` links to the instructions for your installed modules. Official modules share guides for databases, MCP, and Alchemy. Labs modules share guides for GraphQL, cluster counters, receipt workflows, and webhooks. Adding a module preserves your edits and keeps existing app-local guides in place. The index uses plain Markdown links and lists project commands in a single table.
  
  Catalog authors can declare a `markdown-index` to link to guides by path. Catalogs that declare it need a CLI with `contribution:markdown-index` support.
- e6f1ba9: Local Grafana, Effect DevTools, and Worker Tracing contribute to one guide at `.docs/development/telemetry.md`. Adding another module preserves your notes and edits. The server and CLI share one DevTools section. React DevTools adds the browser setup instructions.
  
  Catalog authors can use `markdown-section` to add a task to a shared guide. Catalogs that use this contribution require a CLI with `contribution:markdown-section` support.

## 0.12.1

### Patch Changes

- ceb4545: Catalog authors can require a known sibling call before editing a TypeScript entry point. The CLI and Recipe Builder report a conflict when the project has customized that call.

## 0.12.0

### Minor Changes

- 6540986: Select traces, metrics, or logs with repeatable `--telemetry` flags on `init` and `create`, or use the checkboxes in Recipe Builder. All signals default to off. Shared recipe URLs and copied commands preserve the selection.
  
  ```sh
  stack-effect create orders --telemetry traces --telemetry logs --target server/api:server-http-api
  ```
  
  Catalog authors can use a named `when` condition on a whole contribution. Upgrade the CLI before switching to a registry with guarded contributions.

## 0.11.0

### Minor Changes

- 45ce524: Catalog modules can use `tsconfig-effect-unstable-apis` to add the Effect APIs they use to `allowedUnstableApis` in generated TypeScript 7 projects. Stack Effect keeps existing entries and removes duplicates.
  
  The updated hosted catalogs require Stack Effect 0.26.0. To publish a catalog that uses this contribution, build it with `@stack-effect/author` 0.11.0 and use it with Stack Effect 0.26.0 or later.
  
  New catalog registry starters use these package versions by default.

## 0.10.0

### Minor Changes

- b75d732: Catalog authoring now requires Effect `4.2.0`. Upgrade `@stack-effect/author` and your catalog project's Effect packages together. [#547](https://github.com/lloydrichards/stack-effect/issues/547)

## 0.9.0

### Minor Changes

- 60364d9: Catalog modules can repeat a contribution for every target connected through a named role. Set `cardinality: "many"` on a `required-target` dependency with `fromModule`, then set `forEach` on the contribution. Within each repetition, `connectionIdentifier` and `dependencyPackage` resolve to the current connection.
  
  Catalogs using these fields require a CLI that supports `dependency:connected-target:many` and `contribution:for-each`. See [Repeat a contribution for each connected target](https://stack-effect.lloydrichards.dev/publish-catalog-registry#repeat-a-contribution-for-each-connected-target).

### Patch Changes

- f817bfe: Generated projects use Effect 4.1.7. The catalog starter selects compatible authoring and CLI releases. If `add` reports an Effect version conflict in an existing project, update its Effect dependencies and the `@effect/platform-node-shared` override before retrying.

## 0.8.0

### Minor Changes

- a915718: Catalogs define target directories, tooling defaults, database providers, and named target dependencies. Builder and the CLI use those definitions to generate projects.
  
  CAFE supports a separate Effect server for WebSocket Presence and AI Chat. Rename CAFE apps or resolve a Worker directory conflict in Builder. Alchemy follows the chosen names. AI, database, and Labs library targets have their own target kinds.
  
  Upgrade pinned CLI and authoring tools before using the updated official registry.

## 0.7.0

### Minor Changes

- d612f41: Catalog module and capability dependencies can use `target: "self"` for the requesting target. An explicit identity always selects the named target, even when it has the same kind as the requester.
  
  Migrate custom catalog dependencies that relied on same-kind rebinding to `target: "self"`. Update the CLI before using the new v1 catalog. Consumers of `stack-effect schema` should read the new `target` field in place of `targetKind` and `targetName`.
- d18085e: Catalog templates now use directives such as `{{stack:projectName}}` and `{{stack:#if runtime=bun}}`. Other double braces pass through, so templates can include GitHub Actions or Helm expressions.
  
  Upgrade the CLI and authoring tools together. In custom catalogs, add `stack:` after the opening braces of each Stack Effect token and conditional delimiter, then rebuild and republish the catalog. The public registry URL stays the same.

## 0.6.0

### Minor Changes

- fcd6a81: Import each authoring concept from its own subpath: `@stack-effect/author/Define`, `/Template`, `/Build`, and `/Official`. The root entry still re-exports everything, so existing imports keep working and no migration is needed.
  
  ```ts
  import { defineModules } from "@stack-effect/author/Define";
  import { templates } from "@stack-effect/author/Template";
  import { buildCatalog } from "@stack-effect/author/Build";
  import { loadOfficialCatalog } from "@stack-effect/author/Official";
  ```
- dda3393: `OfficialCatalogUnavailable` and `CatalogBuildError` are now `Schema.TaggedError` classes. `OfficialCatalogUnavailable.message` names only the URL it could not load; read the fetch or decode failure from its new `cause` field instead of parsing the message.
- 776e985: New projects use Effect 4.1.6. Catalog authors should install Effect 4.1.6 with the matching @stack-effect/author release.

## 0.5.0

### Minor Changes

- 6299be7: Generated projects now include root and workspace READMEs with local commands, an initial scaffold recipe, and a link to the Stack Effect documentation. `stack-effect add --yes` preserves user-edited READMEs.
  
  Catalog authors can use the `scaffoldRecipe`, `workspaceTargets`, `projectRoot`, and `runCommand` template tokens and the `hasApps` condition. Catalogs declare these capabilities only when their templates use them.

## 0.4.0

### Minor Changes

- e37f35f: Generated projects now use Effect 4.1.4, Vitest 5, and updated application and build tooling, with migrated crypto, MCP, Foldkit, and Alchemy code.
  
  TypeScript 7 projects with Oxlint now enable the strict Effect preset. Expected platform APIs use explicit allowlists; style suggestions stay visible as warnings. Bun projects use the hoisted linker for TypeScript declaration compatibility.
  
  `@stack-effect/author` now requires Effect 4.1.4. Update the Effect runtime packages together when upgrading an existing author project.
  
  Recipe Builder now treats None tooling selections as absent configuration when generating a preview.
  
  Adding Foldkit RPC, presence, or chat modules now reports a dependency conflict before writing files when an existing target uses a different Foldkit version. Upgrade Foldkit and migrate existing subscriptions to the 0.170 API before adding these modules.

## 0.3.1

### Patch Changes

- a194358: Generated projects and catalog authoring now use Effect 4.0.6.

## 0.3.0

### Minor Changes

- f820f29: Target names now support nested directories while keeping npm package names flat.
  
  For example, `package/sdk/client` creates `packages/sdk/client` with the name `@repo/sdk-client`, and `server/sdk/api` creates `apps/sdk/server-api` with the name `server-sdk-api`. Additions use the same target name to find the existing package. Conflicting package names and overlapping package roots are rejected before files are written.
  
  Generated workspaces register package owners explicitly so nested template manifests do not interfere with dependency installation.
- 1665149: Catalog templates can select content based on the modules attached to a target with `module` and `noModule` conditions.
  
  Publishable libraries now use one `package.json` for workspace use and npm publication. Build before importing the library in the workspace, use `npm run dev` to watch changes, and run `npm run pack` or `npm publish` from the library directory.

## 0.2.0

### Minor Changes

- 7f1b883: Generated projects and catalog authoring now use stable Effect 4.0.0.
  
  The author package requires `effect@4.0.0`. Update imports from `effect/unstable/*` to `effect/*`, using `effect/http-api` for HTTP API modules. `Effect.partition` now returns `[successes, failures]`.

## 0.1.0

### Minor Changes

- 638bb6d: Publish `@stack-effect/author` to define, validate, and build Stack Effect catalogs outside this repository.
  
  ```bash
  npm install @stack-effect/author effect@4.0.0-rc.117 @effect/platform-node@4.0.0-rc.117
  ```
  
  ```ts
  const { json } = await Effect.runPromise(
    buildCatalog(
      { targets: [targets], modules: [modules] },
      { catalogId: "acme", root: new URL("./", import.meta.url) },
    ).pipe(Effect.provide(NodeServices.layer)),
  );
  ```
  
  Define targets and modules with `defineTargets` and `defineModules`, keep file bodies in template files, and build a deterministic v1 catalog document with `buildCatalog`. A catalog that extends the official one declares `requires: ["official"]` and validates against the document from `loadOfficialCatalog`. Finalize scripts are rejected unless you pass `finalizeScripts: "allow"`, and consumers run them only with consent. The package ships ESM with bundled types and needs `effect@4.0.0-rc.117` as an exact peer.
