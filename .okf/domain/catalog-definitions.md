---
type: Contract
title: Catalog definitions
description: Domain definitions and invariants for catalog definitions.
status: stable
sources:
  - id: source-1
    resource: ../../packages/domain/src/Catalog.ts
  - id: source-2
    resource: ../../packages/scaffold/src/internal/recipeResolver.ts
  - id: source-3
    resource: ../../packages/catalog/src/internal/compose.ts
  - id: source-4
    resource: ../../apps/docs/app/content/alchemy.mdx
  - id: source-5
    resource: ../../catalogs/official/src/targetRegistry.ts
generated: { by: codex, at: "2026-12-05T15:07:46+01:00" }
---

# Catalog definitions

## TargetDefinition

Definition:
Catalog entity that describes a scaffoldable target kind and base contributions.

Invariants:

- Identity is `kind`. The `title` is a display label for target pickers and can change independently of the kind.
- Includes contributions and optional scripts.
- An omitted app name and an explicit name equivalent to the catalog default resolve to the same target. Default folders use a kind prefix. React and Foldkit share the default `apps/client` directory while retaining their full kind in their package names. An explicit app name in a Selection or catalog dependency maps to `apps/<name>`, including nested grouping segments and names that equal the catalog default.
- Logical target keys use the canonical kind and normalized name. Blueprint rejects distinct targets that claim the same package name. Plan resolves the actual directory by package name and checks directory ownership under the [repository state decision](../architecture/plan-apply-repository-state.md#preserve-package-ownership).

Connected terms:

- `TargetKind`, `Contribution`, `ScriptDefinition`

In code:

- `TargetDefinition`

The official Shared Package target (`package`) is internal. [^source-5] Modules use it to supply packages such as `packages/domain`. Interactive target pickers omit it. Explicit recipes can still resolve it for compatibility.

## ModuleDefinition

Definition:
Catalog entity that describes attachable capability, compatibility, dependencies, and contributions.

Invariants:

- A dependency may name a role on its requesting module. Dependencies sharing a role declare the same default target. Recipe and Selection can bind that role to a different identity of the same kind. Blueprint retains the role on the required-target edge and rejects unknown, incompatible, or duplicate bindings.
- A required-module dependency can set `bindingModule` to share another module's role binding on the same target. Require that module on `self` and use the same role and default target. Bind the role on the source module. Catalogs using this field declare `dependency:shared-binding`.
- A named required-target dependency can [follow incoming module connections](#connected-target-dependencies).
- CAFE supplies the Worker URL as `VITE_HTTP_API_URL`. WebSocket Presence and HTTP RPC or AI Chat use the separate Effect server through `VITE_WS_URL` or `VITE_RPC_URL`. See the Alchemy guide [^source-4].
- Generated file contents and manifest entry names can resolve packages with `{{stack:dependencyPackage=<module-id>/<role>}}`. The requesting module must belong to the target that writes the contribution. Plan uses its named required-target edge. Catalogs with named dependency roles declare `dependency:role`. Using the token on an app or package target also declares `token:dependencyPackage:target-output`.
- Builder and the CLI carry portable role bindings. Builder uses ownership conflicts from Plan to offer target changes and keeps the resolved graph visible during a conflict.
- Identity is `id: ModuleId`.
- Compatibility is declared via `SupportedOn` rules.
- Dependencies are tagged as `required-target`, `required-module`, or `required-capability`. A required module also requires its owning target. Module and capability dependencies use `target: "self"` for the requesting target, or a target identity for a specific destination. An empty identity name selects that kind’s default. Target dependencies always use an identity. Provider selection must resolve a required capability before Blueprint resolution; recipe resolution does this by [provider strategy](../architecture/catalog.md#capability-provider-resolution "defines provider resolution").
- Children declare same-target parent-child relationships for nested selection UI.
- Modules contribute only to their owning targets; target paths derive from the identity name, including slash-separated group segments.
- A catalog document containing a hierarchical default name, exact owner identity, or dependency identity requires the `target:hierarchical-name` interpreter capability. Ordinary contribution strings do not require it; flat catalog capability sets remain unchanged.
- Legacy `targetPath` metadata is rejected when decoding a catalog document.

Connected terms:

- `ModuleId`, `SupportedOn`, `Contribution`, `ModuleImplication`, `ModuleChild`

In code:

- `ModuleDefinition`

## Connected target dependencies

A named `required-target` dependency can set `fromModule` to follow an incoming dependency from another module. The declared identity gives the expected target kind. Blueprint requires exactly one matching incoming module dependency and checks any explicit binding against that connection. Catalogs using the field declare `dependency:connected-target`.

With `cardinality: "many"`, Blueprint requires at least one connection and keeps a role edge to each matching target. The connections determine the targets. An explicit binding for the many-target role is rejected as unused. Use its package token inside a [repeated contribution](contributions.md#repeat-a-contribution-for-connected-targets). Catalogs with a many-target role declare `dependency:connected-target:many`.

## ModuleChild

Definition:
A parent-child relationship between modules on the same target, used to organize nested selection in interactive CLI flows.

Invariants:

- Required children must support every target their parent supports. Optional children must share at least one supported target with their parent. See source 3.
- Requirement is either `"required"` (auto-selected when parent selected, not user-toggleable) or `"optional"` (user can toggle).
- A module listed as a child is excluded from top-level selection lists (inferred from parent relationship).
- Children are a UI/selection concept only; they do not affect Blueprint dependency resolution.

Connected terms:

- `ModuleDefinition`, `ModuleId`, `Visibility`

In code:

- `ModuleChild`

See the [catalog architecture](../architecture/catalog.md "implemented by").

## Project configuration

Target definitions can declare a placement root (`apps` or `packages`) and a default directory. Explicit names remain relative to that root. Builder, Plan, and Finalize use the same placement metadata. Catalogs without placement metadata retain the legacy directory rules.

A module can declare a configuration value for its tooling category and choose the runtimes for which Builder uses it by default. A shared recipe inherits that default when the field is omitted. A supplied value records the user’s choice, and an empty value clears an optional tool. The copied command resolves omissions against the same catalog defaults. Recipe resolution checks that value in the composed catalog before applying legacy CLI mappings. Catalogs that use placement or tool configuration fields declare the `target:placement` or `module:configuration` capability as applicable. The catalog protocol also accepts the legacy `projectDatabase` field. Recipe Builder derives provider choices from `provides`, `supportedOn`, and capability dependencies.
