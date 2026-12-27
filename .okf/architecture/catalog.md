---
type: Architecture
title: Catalog architecture
description: Catalog composition, v1 protocol checks, read-only lookup, source provenance, and contribution ownership.
status: stable
sources:
  - id: source-1
    resource: ../../packages/catalog/src/Catalog.ts
  - id: source-2
    resource: ../../catalogs/official/src/targetRegistry.ts
  - id: mcp-tool-publishing
    resource: ../../catalogs/official/src/modules/mcp.ts
  - id: mcp-server
    resource: ../../catalogs/official/templates/server-mcp/src/index.ts
  - id: source-3
    resource: ../../catalogs/official/src/moduleRegistry.ts
  - id: labs-library
    resource: ../../catalogs/labs/src/library.ts
  - id: source-4
    resource: ../../packages/domain/src/Catalog.ts
  - id: compose
    resource: ../../packages/catalog/src/Catalog.ts
  - id: protocol
    resource: ../../packages/catalog/src/Protocol.ts
  - id: official-entry
    resource: ../../catalogs/official/src/index.ts
  - id: labs-entry
    resource: ../../catalogs/labs/src/index.ts
  - id: author-entry
    resource: ../../catalogs/author/src/index.ts
  - id: official-service
    resource: ../../catalogs/official/src/service.ts
  - id: loader
    resource: ../../packages/scaffold/src/Catalog.ts
  - id: explorer-loading
    resource: ../../apps/docs/app/atom/catalog-explorer-atom.ts
  - id: explorer-projection
    resource: ../../apps/docs/app/routes/catalog-explorer.tsx
  - id: explorer-canvas
    resource: ../../apps/docs/app/components/catalog-graph/catalog-canvas.tsx
  - id: catalog-canvas-panel
    resource: ../../apps/docs/app/components/organisms/catalog-canvas-panel.tsx
  - id: selection-canvas-panel
    resource: ../../apps/docs/app/components/organisms/selection-canvas-panel.tsx
  - id: selection-routes
    resource: ../../apps/docs/app/components/catalog-graph/selection-projection.ts
  - id: selection-branches
    resource: ../../apps/docs/app/components/molecules/selection-tree.tsx
  - id: preset-discovery
    resource: ../../apps/docs/app/workers/recipe-builder/recipe-builder.worker.ts
  - id: preset-projection
    resource: ../../apps/docs/app/components/recipe-builder/preset-targets.ts
  - id: preset-editor
    resource: ../../apps/docs/app/components/recipe-builder/target-selector/use-target-editor.ts
  - id: target-picker
    resource: ../../apps/docs/app/components/recipe-builder/target-selector/target-options.tsx
  - id: provider-resolution
    resource: ../../packages/scaffold/src/internal/recipeResolver.ts
    title: Recipe capability provider resolution
  - id: workspace-selection
    resource: ../../apps/cli/src/commands/catalog.ts
  - id: recipe-errors
    resource: ../../packages/domain/src/Recipe.ts
    title: Provider strategy and provider errors
  - id: scaffold-integration
    resource: ../../catalogs/official-integration/test/Scaffold.test.ts
  - id: materialized-workspace
    resource: ../../catalogs/official-integration/test/MaterializedWorkspace.test.ts
    title: Official catalog scaffolding integration tests
  - id: mcp-ui-target
    resource: ../../catalogs/labs/src/mcp-app.ts
  - id: workspace-monorepo-dev
    resource: ../../catalogs/official/src/modules/init.ts
  - id: mcp-ui-counter
    resource: ../../catalogs/labs/src/counter-mcp-app.ts
  - id: mcp-ui-selection
    resource: ../../apps/docs/app/components/recipe-builder/mcp-ui-selection.ts
  - id: todo-database-role
    resource: ../../catalogs/official/src/modules/server.ts
  - id: module-choices
    resource: ../../apps/docs/app/components/recipe-builder/module-choices.ts
generated: { by: codex, at: "2026-12-15T17:03:57+01:00" }
---

# Catalog architecture

`@repo/catalog` owns the runtime catalog. It holds three parts:

- `Catalog.compose` composes catalog fragments into one set of definitions. It validates each fragment's shape, then checks duplicate IDs, references, ownership, conflicts, and Finalize scripts across the union. When fragments come from named sources, it also applies the source rules and records each definition's source.
- The `Protocol` module holds the v1 protocol checks: `V1_INTERPRETER_CAPABILITIES`, `validateCapabilities`, and `decodeDocument`.
- `CatalogReader` provides read-only lookup and projections for Blueprint resolution, recipe selection, CLI graphs, and Recipe Builder. `CatalogReader.fromFragments` builds it from composed fragments. It does not own mutable generated workspaces.

`@repo/catalog` does no network or cache work. `CatalogLoader` in `@repo/scaffold` fetches documents and hands them to composition, as described in [catalog loading](catalog-loading.md "provides the composed catalog"). The [distribution decision](catalog-distribution.md "sets delivery and freshness policy") and the [source selection decision](catalog-source-selection.md "sets rules for composing sources") set the policy it follows. The [catalog definitions contract](../domain/catalog-definitions.md "defines the entities") defines targets, modules, and children.

Official, Labs, and Author each export a `Catalog.define` program from `src/index.ts`. Run `stack-effect catalog build catalogs/official/src/index.ts` from a checkout to build Official. The entry sets `BuildRoot` to its package directory and uses `order: "declaration"` to preserve the published sequence. Each `src/service.ts` supplies the entry directory for static callers. Labs and Author validate their references against the local Official document and publish only their own definitions. [^official-entry] [^labs-entry] [^author-entry]

## Source organization

- `catalogs/official/src/targetRegistry.ts` defines target kinds and base contributions.
- `catalogs/official/src/moduleRegistry.ts` yields individual modules and feature programs from `catalogs/official/src/modules/`.
- `catalogs/official/templates/<owner>/` holds generated file bodies. Follow the source path in `Catalog.copy` or `Catalog.template` to find shared templates and runtime variants. Edit their generated files first using the [catalog authoring workflow](../guides/catalog-authoring.md "governs template changes").
- `catalogs/author` defines the author catalog, which generates a standalone [catalog registry project](catalog-registry-project.md "records its shape").
- `packages/catalog/src/internal/catalogReader.ts` indexes target kinds, module IDs, and capability providers.

Targets include workspace, package, server, CLI, React, and Foldkit destinations. Treat `targetRegistry.ts` as the complete list, rather than copying an exhaustive inventory into documentation. The `Registry` in these file names is naming only; it is not the hosted registry.

The official `package-ai` and `package-db` kinds use the shared package base and default to `packages/ai` and `packages/db`. Their base files set up a private TypeScript package. Model providers, toolkits, database providers, and repositories remain module contributions. SQLite and Postgres are alternatives for `db-sql` on every `package-db` target. Named SQLite packages use `data/<package-path>/app.sqlite` under the project root. The default `packages/db` target uses `data/app.sqlite`. Modules that require SQLite explicitly, such as the Labs Persisted Queue, keep that dependency. (Sources `source-2`, `source-4`.)

Labs defines the `package-library` target, which defaults to `packages/sdk`. Publishable Library adds a compiled npm entry point on Bun and Node. Graph Task Planner exports source for a private library and compiled output when Publishable Library is selected. The Official publishing module is internal so existing named Shared Package recipes can still resolve it. New publishing selections use the Labs Library target. (Source `labs-library`.)

## Official catalog integration tests

`@repo/catalog-official-integration` exercises the official catalog through Scaffold's public services. It owns tests for generated tooling, READMEs, and Alchemy deployment files. Its dependencies point to both the official catalog and Scaffold, so Scaffold can keep using the official catalog as a test fixture without creating a workspace dependency cycle. Run the suite with `bun run test --filter=@repo/catalog-official-integration`.

Its materialized-workspace tests apply representative module combinations to a memory filesystem and compare the whole repository tree before and after Apply (source `materialized-workspace`). They check that Apply changes exactly the files Plan promised, that modules sharing a composed file such as a JSX slot all reach it, that an incremental add keeps user fields and files, and that replanning an unchanged project classifies every outcome unchanged and writes nothing. Host E2E tests in `apps/cli/e2e` keep the behavior a memory filesystem cannot show: Git initialization, package manager installs, Finalize scripts and other subprocesses, executable wiring, and platform filesystem behavior such as permissions and atomic renames.

## Lookup and projections

Recipe Builder discovers stack presets as public, workspace-compatible modules in the `preset` category. A preset uses ordinary catalog dependencies. The builder shows resolved non-workspace targets from the preview Blueprint alongside explicitly selected targets. Required module edges identify modules that the builder includes automatically. Selecting an optional module on a resolved target can add that target to the explicit Selection.

Recipe Builder searches target titles, descriptions, and source names in the composed catalog. Opening a target shows the destination and accepts an optional name before the target joins the Selection. The picker uses the catalog's placement and checks an explicit name against existing target paths and package names. (Source `target-picker`.)

`getTarget` and `getModule` fail with `CatalogNotFound` for unknown identifiers. `isSupportedOn` checks a concrete target identity. `getSupportedModules` filters by target kind and optional visibility, so callers that need exact-identity compatibility must still check the identity.

`getSource` returns the selected source that supplied a target or module, when sources are named. `getTargetKinds` supports visibility filtering. `getImplications` and `isImpliedByAny` expose implication metadata. `getCapabilityProviders` finds modules that provide a capability on a concrete target. `toBuilderCatalog` projects definitions for selection, while `toGraph` exposes catalog relationships.

Graph nodes are target and module definitions. Edge kinds are `supportedOn`, `requiredModule`, `implies`, and `childOf`. This graph is distinct from the resolved [Blueprint graph](../domain/blueprint-graph.md "instantiates selected definitions").


Explorer accepts Recipe Builder's shareable recipe query. It selects catalog nodes by target kind and module ID, so named instances of the same target kind share a node and a hidden module maps to its bundle. The return link carries the original recipe query, including target names and settings. Explorer interactions are local to the graph and leave the recipe query intact. Reset to recipe restores the URL-derived selection, including an empty one. External catalogs from the query require an explicit choice before the Explorer fetches them. If a requested source shares a name or URL with a built-in suggestion, Explorer preserves the requested source. See [catalog source selection](catalog-source-selection.md#report-sources-in-every-client) for dependency toggles. (Source `explorer-projection`.)

Explorer loads catalog data through an Effect atom using the same browser catalog loader Layer as the Builder worker. A failed load can be retried with the current sources. The last successful graph remains visible while a replacement loads. The layout worker owns graph bundling and positioning. React owns rendering, focus, and gestures. Superseding a request releases its layout worker. (Source `explorer-loading`.)

The Explorer route owns catalog source state and supplies it to the `CatalogCanvasPanel` organism. `CatalogCanvas` owns graph interaction and supplies selection state to the `SelectionCanvasPanel` organism. The organisms render the panels and handle focus within them. (Sources `explorer-projection`, `explorer-canvas`, `catalog-canvas-panel`, `selection-canvas-panel`.)

The Selection panel projects the canvas routes and automatically included modules. The shared `SelectionTree` molecule draws the branches and marks requirements with locks. The panel supplies the row interactions and removal buttons. A continuation stays at the current indentation level. A fork starts a nested branch below its origin, and the continuation guide runs beside that group. When several branches continue from one node, the sidebar favors the route whose selected endpoint is farthest from that node. (Sources `selection-routes`, `selection-branches`.)

## Ownership and dependencies

A module contributes only to its owning target. Cross-target effects use tagged dependencies or implications. A client API module can require domain contracts and imply a server counterpart; it cannot directly write into the server target.

`required-target` requires a target identity. `required-module` requires a module attachment and its target. `required-capability` asks for a provider on a target; recipe or selection handling must resolve that provider before Blueprint resolution. `provides`, `conflictsWith`, and categories describe selectable alternatives.

Recipe Builder uses inline radio groups for public modules that provide the same capability on a target. It also shows a single provider as a radio option when a module on that target requires the capability. Switching removes the previous provider and selected modules that require it. Other module conflicts appear in the module list. [^module-choices]

When recipe resolution reports an ambiguous capability provider, Builder shows the resolver's candidates on the required target. A concrete module dependency locks that module. A capability dependency allows replacing its provider. Builder uses the same runtime compatibility defaults as Blueprint.

Database Package uses the standard target picker. SQLite and Postgres appear on the target through their shared `db-sql` capability. The recipe resolver selects a sole compatible provider or reports a choice when several match. Builder stores an explicit choice as a module on the target and shares it through the ordinary `target` parameter. (Sources `target-picker`, `module-choices`, `provider-resolution`.)

Todo HTTP and RPC require the same `server-todo-persistence` module on their server. Its `database` role defaults to `package-db/db`. A recipe can bind it to another Database Package. Todo Repository then requires `db-sql` on its own target, and generated server imports and manifest dependencies use the package resolved for that role. The CLI and Builder share links carry the binding as `bind-target`. (Sources `todo-database-role`, `provider-resolution`.)

## MCP tool publishing

Official Tool Publishing keeps static tools on Effect toolkit registrations in `McpCapabilities`. Text results use MCP content. Structured results retain their schema for typed consumers. Effect owns MCP error classification and input continuation. Selecting the optional Workshop Tools module registers an elicited schedule and a Markdown handout source through `McpCapabilities`. The generated direct Effect client completes the schedule form. Discovery and dispatch read the handout file on each request. The base MCP server owns the optional `MCP_MAX_SESSIONS` setting for stateful protocols. See sources `mcp-tool-publishing` and `mcp-server`.

## MCP UI targets

The Labs `mcp-ui` target requires one `mcp-ui-renderer` provider. React, Lit, and Foldkit each export a built `mcp-app.html` from the UI package. The UI's `mcp-ui-connect` module requires the page-serving module on its associated MCP server. A recipe can bind the UI's `server` role to a named server.

The server's page-serving module follows the incoming connections through its many-target `view` role. It adds a package dependency and a page layer for each connected UI. Each layer serves its own `ui://stack-effect/<package>` resource. The [connected target contract](../domain/catalog-definitions.md#connected-target-dependencies) defines how Blueprint validates these connections. [^mcp-ui-target]

The root `dev` command builds the connected UIs before starting the MCP server. Vite+ builds the MCP UI packages and their dependencies before launching the parallel dev tasks. Turborepo and Nx use the MCP server's package dependencies to order its `dev` task after the UI builds. Each UI watcher preserves its build output directory so the server can keep serving the page during rebuilds. [^workspace-monorepo-dev] [^mcp-ui-target]

An optional feature can use a single-target role on the same server. The Cluster Counter tool refers to one UI's resource, so two Counter UIs need separate MCP servers. The Counter feature reuses the UI connection's `server` binding. Recipe Builder checks the loaded declarations before sharing or splitting servers. Its old share-link migration moves a server-side UI binding to the UI's `server` role. See sources `mcp-ui-counter` and `mcp-ui-selection`.

## Capability provider resolution

`RecipeResolver.resolve` resolves providers before it returns the Selection. It walks every module the Blueprint would attach: selected modules, target required modules, `required-module` dependencies, and providers it adds, until nothing changes. A requirement is met when the Selection already has a module on the dependency target that provides the capability. A non-package dependency on the requester's own kind means the requester's target, as in Blueprint.

Capability requirements wait until the walk has reached every hard dependency: target required modules and `required-module` dependencies. When a module Blueprint attaches that way already provides the capability on the dependency target, that module joins the Selection and no strategy applies, because Blueprint reads providers from the Selection. It joins even when a requester cannot reference its source, so Blueprint names it in its error instead of rejecting a second provider.

Blueprint attaches one provider per target and capability, and every module that requires it there must be able to reference it. So recipe resolution decides once for each target and capability, for every requester queued at that point. The candidates are the catalog's `getCapabilityProviders` for that target with `requestingModuleIds`, in catalog order, that support the configured runtime and come from a source every requester may reference: its own source, or one its source declares in `requires`, as in catalog composition. Providers from other sources are neither added nor counted as alternatives. Provider errors carry the requesters as `requestingModuleIds`, sorted by id. The `providerStrategy` decides:

- `fail-on-ambiguous` adds the only candidate and fails with `AmbiguousRecipeProvider`, listing every candidate, when there are several. `init`, `add`, `create`, `catalog workspace reset --target`, and Recipe Builder previews use it.
- `first-provider` adds the first candidate. Without `--target`, `catalog workspace reset` keeps the first provider in catalog order for each capability on each target. It skips modules that directly or indirectly require a discarded provider through a `self` dependency. For example, the default MCP UI keeps React and its counter form and skips the Lit and Foldkit variants. [^workspace-selection]
- `explicit` adds the provider it names for that target and capability when it is a candidate, fails with `InvalidRecipeProvider`, listing the candidates, when it is not, and otherwise behaves like `fail-on-ambiguous`.

Every strategy fails with `MissingRecipeProvider` when there is no candidate. The provider joins the dependency target, and an absent target joins the Selection under the dependency's identity so Blueprint finds it. When the Selection already holds several providers, recipe resolution leaves them for Blueprint to reject. Identical recipes and catalogs give identical Selections. Candidates follow catalog order, and the provider choice for a target does not depend on the order the recipe lists its requesters.

Children organize same-target selection UI. Required children are selected by that UI; they are not a substitute for dependency declarations. Visibility controls presentation, not authorization.

## Contributions

Definitions contain arrays of tagged `Contribution` values. Full files, package JSON entries, call arguments, object fields, and JSX slots remain semantic inputs to planning and composition. A package module publishes its entry points as `package.json` `exports` subpaths, not as re-exports in a composed `src/index.ts`; the v1 protocol rejects the retired `barrel-export` kind. See the [contribution contract](../domain/contributions.md "defines package entry points") for the rule and how existing projects are treated. Token resolution uses `ContributionTokenContext` and `StackConfig`.

See [contribution contracts](../domain/contributions.md "defines payloads"), [ID naming](catalog-id-semantics.md "guides identifiers"), and [compiled catalog research](../research/compiled-catalog-profiles.md "explores optional snapshots").

[^module-choices]: See the `module-choices` source.
