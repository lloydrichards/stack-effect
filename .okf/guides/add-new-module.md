---
type: Guide
title: Add a catalog module
description: Define a module with current tagged dependencies and target-owned contributions.
status: stable
sources:
  - id: source-1
    resource: ../../packages/domain/src/Catalog.ts
  - id: source-2
    resource: ../../catalogs/official/src/modules/domain.ts
  - id: source-3
    resource: ../../catalogs/official/src/moduleRegistry.ts
  - id: source-4
    resource: ../../catalogs/labs/src/receipt-app.ts
  - id: source-5
    resource: ../../catalogs/official/src/dependencies.ts
  - id: package-exports
    resource: ../../catalogs/official/src/packageExports.ts
  - id: linked
    resource: ../../catalogs/official/src/linked.ts
  - id: workspace-helpers
    resource: ../../catalogs/official/src/workspaceModules.ts
  - id: workspace-target
    resource: ../../catalogs/official/src/targetRegistry.ts
  - id: workspace-modules
    resource: ../../catalogs/official/src/modules/init.ts
  - id: effect-guidance
    resource: ../../catalogs/official/templates/workspace-agents-md/effect-guidance.md
generated: { by: codex, at: "2026-12-15T19:32:42+01:00" }
---

# Add a catalog module

Start with the [catalog authoring workflow](catalog-authoring.md "validates generated output"). Choose a [module ID](../architecture/catalog-id-semantics.md "guides naming") that describes the owning layer and capability.

## Choose a display title

Write a short noun phrase that names what the module adds. Lead with the feature or artifact, as in `AI Chat` or `Receipt Workflow Form`. Use the product name on its own when it identifies the choice, as in `Vitest`.

- Let the target heading identify the owner. Use `Cluster Counter Form` on both React Client and Foldkit Client. Keep role words when they describe the contribution, as in `HTTP API Client`, `HTTP API Endpoints`, and `HTTP API Contracts`.
- Add a technology qualifier when it distinguishes choices, as in `Todo Endpoints (HTTP API)`. Lead with technology in familiar names such as `WebSocket Presence`.
- Give equivalent contributions the same title across targets. Check the Recipe Builder module picker and dependency tree, and the CLI picker. Distinguish different contributions that can appear together, such as `Biome Linting` and `Biome Formatting`. If equivalent titles need disambiguation in a mixed view, show the owning target beside the title.
- Use title case and preserve product capitalization. Put prerequisites and implementation details in the description. Keep the module ID stable when editing its display title.

## Define the module

After validating the generated files, add the module to the relevant file in `catalogs/official/src/modules/`. Keep the file body in `catalogs/official/templates/<module-id>/<path>`. For example, this module adds a schema and exports it from the domain package.

```typescript
import * as Catalog from "@stack-effect/author";
import { exportSource } from "../packageExports";
import * as Targets from "../targetRegistry";

const domainTarget = Targets.Package.named("domain");

const Health = Catalog.module("domain-health-contracts", {
  title: "Health Contracts",
  description: "Shared health check schemas",
  on: [domainTarget],
  contributions: [
    Catalog.copy(
      "templates/domain-health-contracts/src/Health.ts",
      Catalog.targetPath("src/Health.ts"),
    ),
    exportSource("Health"),
  ],
});
```

Register `yield* Health` inside `domainModules`. If you create a new feature, yield it in `catalogs/official/src/moduleRegistry.ts`. Registration order determines the order in the published JSON.

`exportSource("Health")` maps `./Health` to `./src/Health.ts`. In Labs, import this helper from `@repo/catalog-official/package-exports`. Use `pkg.export` with explicit paths for nested files, compiled output, or conditional exports (source `package-exports`).

Templates may contain tokens and `{{stack:#if}}` blocks, so they are excluded from type-checking, linting, formatting, and Git line-ending conversion. Git, Oxfmt, and Oxlint read some file names in nested directories, so store `.gitignore`, `.gitattributes`, `.oxfmtrc.json(c)`, `.oxlintrc.json`, and `.editorconfig` templates with the dot replaced by an underscore, such as `_gitignore`, and keep the contribution `path` as `.gitignore`. A test in `catalogs/official` enforces this. Short fragments, such as `ts-call-arg` arguments, stay inline.

Use `Targets.Package.named("domain")` for the domain package alone or `Targets.Package` for every package of that kind. Visibility defaults to public. Internal modules remain available for dependency resolution.

## Declare cross-target requirements

Keep contributions on the owning target. For example, a server module can require the API contracts on the domain package.

```typescript
dependencies: [
  Catalog.requiresModule("domain-api-contracts", { on: domainTarget }),
]
```

Omit `on` to require the module on the requesting target. A module requirement already requires the target to exist. Use `Catalog.requiresTarget` when you only need the target.

For a workspace guide or an Effect API allow-list, import `workspaceGuide` or `workspaceEffectApis` from `../workspace` in Official modules. In Labs and Author, use `@repo/catalog-official/linked` to target the Official workspace. Pass the returned definition to `Catalog.module` and add its `.dependency` to the feature that needs it (sources `linked` and `workspace-helpers`).

A `required-capability` contains `target` and `capability`. Selection must choose a concrete provider before Blueprint resolution. Providers declare `provides`, and incompatible alternatives may declare `conflictsWith`.

For the browser Receipt Workflow, the API requires a database-owned module that in turn requires `db-sql`. Recipe Builder offers the compatible providers through its capability chooser. Keep provider-specific file contributions on `package-db/db` so `module=` conditions can see the selected provider. See source 4.

An implication uses `{ targetKind, moduleId }` in `implies`. It connects selection across target kinds; recipe and CLI handling resolve the concrete target. A child uses `{ moduleId, requirement: "required" | "optional" }` in `children`. Children organize same-target selection and do not replace Blueprint dependencies.

## Choose contribution operations

Use `file` for authoritative content. Set `conflictOnModify` when replacing existing content should require a decision. Use `Catalog.packageJson()` for an export, dependency, devDependency, or script.

For edits to an existing TypeScript file, share the path and import with `Catalog.typescript(path, source)`. Use `callArgument` to add an argument or `objectField` to add a property to an object passed to a call. Use `Catalog.jsxSlot` to insert a component at a JSX marker.

Give each public module of a package its own `exports` subpath named after the module, and import it through that subpath from other targets. Do not add a root `src/index.ts` of re-exports. See the [contribution contract](../domain/contributions.md "defines package entry points").

Use `EFFECT_VERSION` from `@repo/catalog-official/dependencies` for Effect packages that release with `effect`. Official modules can import it from `../dependencies`. A module contribution requires that version in an existing target. Generated manifest seeds carry the version as the default for new targets. Update those seed pins alongside the shared constant.

To add the domain package to the target’s dependencies, declare `const pkg = Catalog.packageJson()` and include this edit in `contributions`.

```typescript
pkg.workspace("@repo/domain")
```

Finish the reset, diff, and validation cycle in the authoring workflow. Check the catalog graph and selection behavior. For a missing module, check that `moduleRegistry.ts` registers its feature and that the identifier is spelled correctly; for a missing picker entry, check visibility, supported identity, and parent-child membership.

## Add workspace-wide agent instructions

The official workspace target requires `workspace-agents-md` for its plain Markdown `AGENTS.md`. The module creates the file when it is missing or empty. If existing instructions differ from the template, `stack-effect add` reports a file conflict and leaves them in place unless the user chooses to replace them.

Keep the root instructions short. Put feature-specific commands and procedures in the installed `.docs/` guides. For example, the Vitest module adds `.docs/agents/testing.md`, and the project guide index lists it when installed (source `workspace-modules`).

Keep shared Effect API lookup and coding guidance in `.docs/agents/effect-guidance.md`. The root `AGENTS.md` and project guide index link to it. The guide points at the exact Effect release used by the generated package (source `effect-guidance`).
