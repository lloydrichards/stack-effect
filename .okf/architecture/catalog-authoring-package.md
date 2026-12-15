---
type: Architecture
title: Catalog authoring package
description: How the author package builds v1 catalogs and exposes its API to repository and npm consumers.
status: stable
sources:
  - id: define
    resource: ../../packages/author/src/Define.ts
  - id: template
    resource: ../../packages/author/src/Template.ts
  - id: build
    resource: ../../packages/author/src/Build.ts
  - id: official
    resource: ../../packages/author/src/Official.ts
  - id: package
    resource: ../../packages/author/package.json
  - id: entry
    resource: ../../packages/author/src/index.ts
  - id: bundle
    resource: ../../packages/author/tsdown.config.ts
  - id: verify
    resource: ../../packages/author/scripts/verify-package.ts
  - id: tools
    resource: ../../packages/author/test/fixtures/greeting/tools.ts
  - id: roles
    resource: ../../packages/author/test/fixtures/greeting/roles.ts
  - id: migration
    resource: ../../packages/author/test/fixtures/greeting/migration.ts
  - id: author-docs
    resource: ../../apps/docs/app/content/author.mdx
  - id: registration
    resource: ../../packages/author/test/Define.test.ts
  - id: rendering
    resource: ../../packages/author/test/Template.test.ts
  - id: contract-review
    resource: ../../packages/author/test/README.md
generated: { by: codex, at: "2026-12-15T17:03:57+01:00" }
---

# Catalog authoring package

`@stack-effect/author` turns TypeScript definitions and template files into a v1 [catalog document](../domain/catalog-sources.md "produces this document"). Official, Labs, and Author use the same public API as external catalogs.

The public modules are `@stack-effect/author/Build`, `Define`, `Template`, and `Official`. The package root re-exports all four. Repository catalogs use the same package names as external authors.

## Declare targets and modules

New catalogs use `Catalog.define`. The definition-group authoring API (`defineModules`, `defineTargets`, `templates`, and `buildCatalog`) is deprecated and still supported for existing catalogs. Authors can migrate groups with `Catalog.include`. The author docs link the walkthrough and the API reference generated from the four public modules. [^author-docs]

- `defineTargets(import.meta.url, [...])` and `defineModules(import.meta.url, [...])` group definitions in their JSON shape. Each group records its source file, which build errors and provenance name.
- In a `Catalog.define` entry, `yield* Catalog.include({ targets, modules })` publishes existing groups alongside yielded declarations. Both forms share one ID check before file rendering. The build retains group sources, template provenance and Finalize policy.
- `Catalog.module(definition)` reads `definition.id` and `definition.options` and creates a fresh declaration just like `Catalog.module(id, options)`. Both forms record the call site as the source and carry the service requirements of deferred edits.
- `Catalog.allRuntimes` lists Bun, Node and Deno in that order. `Catalog.bunAndNode` lists Bun and Node. These fixed lists publish explicit runtime choices. Omitting `supportedRuntimes` still leaves the field absent.
- `Catalog.define` sorts targets by kind and modules by ID by default. With `order: "declaration"` each list follows the first yield of each declaration, including groups registered with `Catalog.include`. Both modes preserve contribution order. An omitted `requiredModules` stays absent, while an explicit empty list stays empty.
- A yielded declaration that uses `external("official").target(kind)` or `.module(id)` links Official. In a monorepo the publisher can export those references for extensions to import. An entry using legacy groups can link with `requires: ["official"]`. All forms share the `official` document or loader supplied to `Catalog.define`. The build checks duplicate local IDs before loading it, evaluates the loader once per linked build, and leaves it unused for a bare ID alone. An explicit Official reference resolves only in that document.
- A named target or cross-target module dependency exposes `packageName`. When an edit uses it, the owning module must declare that dependency. The build encodes `{{stack:dependencyPackage=<module>/<role>}}` in the published contribution. The scaffolder resolves it from the recipe binding in both file text and package dependency keys.
- `Catalog.forEach(clients, client => [...])` publishes a group of edits for a declared many-target role. During scaffolding, each connected client supplies its own `client.identifier` and `client.packageName`. A module can publish several groups side by side. Nesting repetitions fails the build with both role names and the destination. See the [repetition contract](../domain/contributions.md#repeat-a-contribution-for-connected-targets) and source `roles`.
- A workspace module's `configures` declares a tool setting and value. The build adds the setting to the module's categories. Optional `defaultFor` runtimes must be supported by the module. Two modules can share a category such as `quality` and provide defaults for different settings. Two defaults for the same setting and runtime fail validation. The diagnostic names both modules, the setting, and the runtime. An explicit project choice takes precedence. See source `tools` and [project configuration](../domain/catalog-definitions.md#project-configuration).
- `Catalog.copy` embeds a whole file. `Catalog.template` embeds text in a contribution field, including `previousContents` for a guarded replacement. Both read from `BuildRoot` and reject sources that resolve outside it. The older `templates(base)` resolves paths relative to its base URL.
- `Catalog.copyAll(directory)` discovers all regular files, including dotfiles, after metadata validation. It rejects empty trees, symlinks and special files. It orders files by their full relative paths with `/` separators and `Order.String`. `Catalog.copyFiles(directory, files)` uses only the listed paths in declaration order. Both mirror the paths under the selected target and produce ordinary file contributions with individual provenance, shared copy options and any enclosing conditions or role.
- `Catalog.byRuntime({ bun, node, deno })` returns inline project text. The publisher encodes each non-null value as a v1 runtime condition in declaration order within a single contribution. The scaffolder resolves the text. Whole-file renderers still use `ctx.config.byRuntime`.
- `Catalog.typescript(path, source)` shares an import and destination across ordered `callArgument` and `objectField` edits. Each call emits one v1 contribution. Only `objectField` can omit the import. `Catalog.mergeLayer` uses the same call edit for `Layer.mergeAll`. The [composition rules](../domain/contributions.md#migrate-a-known-composition-point) govern argument placement and sibling checks.
- `Catalog.jsxSlot` publishes one `jsx-slot` contribution. A named component defaults to a self-closing element. Explicit content overrides that markup and can also stand alone with an optional import.

Use `Catalog.packageJson()` for the selected target’s manifest. An explicit destination remains workspace-relative, so `Catalog.packageJson("package.json")` edits the workspace root. `pkg.workspace(name)` contributes the same entry as `pkg.dependency(name, Catalog.workspaceDependency)`, including when a role supplies the package name. It does not select a target or module.

## Build a document

`buildCatalog(catalog, options)` decodes every definition strictly, resolves templates, composes the result with `Catalog.compose`, and checks v1 capabilities. It fails with a `CatalogBuildError` whose issues name their source files and templates.

- `catalogId` names the document, and `root` bounds every source and template path. Reported paths are relative to `root`, so builds are portable.
- `finalizeScripts` defaults to `"reject"`. `"allow"` publishes Finalize scripts; consumers still decide whether to run them.
- `requires: ["official"]` needs the official document as `official`. `loadOfficialCatalog` fetches it. The build composes the official document beside the authored one, so references are checked as the CLI checks them. The official definitions are used only for validation and never appear in the output, which declares `requires: ["official"]`.
- The result holds `json`, the decoded `document`, and `provenance`. Provenance sits beside the document, not inside it: one `DefinitionProvenance` per definition, with its source file and the template behind each template-backed field.

## Publish `@stack-effect/author`

`packages/author/src` owns the modules and `packages/author/test` owns their matching suites. tsdown bundles the four source entries and the root into ESM and type declarations, including the private catalog and domain dependencies. Workspace imports resolve to source, preserving domain class identity across packages. Changesets publishes the staged npm package from `packages/author/dist`. The package declares `effect` as an exact peer, with no range, so authors supply the one runtime version the code was built against. `verify:package` packs the tarball, or with `--registry` uses the published version, and installs it into a clean project with no links into this repository. It then builds a catalog there.

The generated catalog registry project depends on this package with a `~` range, and pins `effect` to the same version as the peer.

## Run a programmatic entry

For a programmatic entry, the CLI and `buildEntry` provide `EntryDirectory`, the absolute parent of the selected filename, on each run. The exported Effect provides `BuildRoot.layer(relative)` around its publisher layers. A layer acquired at startup, a copy, and a generated file all see the same catalog directory. Two exports in a cached module may choose different roots. Static callers supply the entry directory when running a composed entry.

The build checks local IDs before loading Official, then checks declaration metadata against the linked catalog before it reads templates or runs file generators. A conflicting workspace default or a dependency on an incompatible target fails at this stage. See the registration tests [^registration]. Once rendering starts, independent file failures appear together, including unreadable copies, unsupported tokens in copied templates, and thrown renderer errors. Copies identify the source and destination. Runtime renderers identify each failed runtime. [^rendering]

The package type-checks the Vite fixture and inference tests against the public API.
