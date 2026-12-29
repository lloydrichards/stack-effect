---
type: Contract
title: Contributions and configuration
description: Domain definitions and invariants for contributions and configuration.
status: stable
sources:
  - id: source-1
    resource: ../../packages/domain/src/Catalog.ts
  - id: source-2
    resource: ../../packages/domain/src/Plan.ts
  - id: protocol
    resource: ../../packages/catalog/src/Protocol.ts
  - id: package-layout
    resource: ../../.agents/skills/stack-effect-design/SKILL.md
  - id: loader-tests
    resource: ../../packages/scaffold/test/Catalog.test.ts
  - id: contribution-resolver
    resource: ../../packages/scaffold/src/internal/contributionResolver.ts
  - id: markdown-composition
    resource: ../../packages/scaffold/src/internal/markdownComposition.ts
  - id: env-composition
    resource: ../../packages/scaffold/src/internal/envComposition.ts
  - id: official-workspace
    resource: ../../catalogs/official/src/targetRegistry.ts
  - id: browser-chat-telemetry
    resource: ../../catalogs/official/src/modules/browser-chat-telemetry.ts
  - id: browser-presence-telemetry
    resource: ../../catalogs/official/src/modules/browser-presence-telemetry.ts
  - id: chat-mcp-telemetry
    resource: ../../catalogs/official/src/modules/chat-mcp.ts
generated: { by: codex, at: "2026-12-13T22:16:19+01:00" }
---

# Contributions and configuration

## Contribution and NormalizedContributions

Definition:
Declarative desired repository state from targets/modules.

Invariants:

- `Contribution` is a tagged union of `file`, `env-example`, `markdown-section`, `markdown-index`, `pkg-json-entry`, `tsconfig-effect-unstable-apis`, `ts-call-arg`, `ts-object-field`, and `jsx-slot`. `NormalizedContributions` groups resolved target and module contributions.
- `NormalizedContributions`, `TargetContribution`, and `ModuleContribution` are internal to scaffold planning (source `contribution-resolver`). Clients do not import them. Planning keeps each contribution's target and module so a Plan conflict can name its contributors.
- Values are declarative intent, not direct apply results.
- A module contribution can [repeat for each connected target](#repeat-a-contribution-for-connected-targets).
- A generated package exposes each public module as its own `package.json` `exports` subpath, contributed as a `pkg-json-entry` with field `exports`, such as `./Api` mapped to `./src/Api.ts`. Consumers import the subpath, such as `@repo/db/TodoRepository`. Modules do not compose a root `src/index.ts` of re-exports. This follows the layout rule in the package design skill (source `package-layout`, "Lay out a package").
- The protocol no longer has a `barrel-export` contribution. A registry document that still contains one fails to decode with `CatalogDocumentInvalid`, and one that only declares `contribution:barrel-export` fails with `CatalogCapabilityUnsupported` (sources `protocol` and `loader-tests`). The kind was removed outright because no third-party catalogs depended on it.
- Existing projects keep any `src/index.ts` that an earlier scaffold composed. Plan no longer targets that path, so `add` neither updates nor deletes it, and no migration runs. Its re-exports keep working until the owner removes them.

Connected terms:

- `TargetContribution`, `ModuleContribution`, `Plan`

In code:

- `Contribution`

A `file` contribution with `createOnly: true` seeds a missing file. An ordinary file contribution for the same path takes precedence. TypeScript composition can use the seed on creation and retains the existing file as its input on subsequent adds. Catalogs using this option declare `contribution:create-only`. See sources `source-1` and `protocol`.

Adding a package export preserves other subpaths blocked with `null`. Replacing a `null` on the requested subpath requires a conflict decision.

## Share a Markdown guide

Use `markdown-section` for tasks that belong on one page. Contributions to a page share its path and title. Each section has a stable `sectionId`. Its Markdown `contents` start with one unique `##` heading. Deeper headings may appear in the section body. Plan and Apply recognize the page title and section headings from the loaded catalog, including sections contributed by target kinds outside the current selection. Plan renders candidate headings using the selected targets, names and paths from installed package manifests, and catalog target defaults. It matches the resolved guide path and title. Missing sections are inserted in ID order. Existing section text keeps the reader's edits. An unrecognized title, unrecognized or duplicate section heading, or incomplete Markdown block requires a conflict decision.

App and package features that share a root guide request its contributions through workspace module dependencies. A second app that requests the same section shares the existing copy. Catalog documents using this operation declare `contribution:markdown-section`.

Use `markdown-index` to link to installed guides. Each entry names a Markdown file relative to the index and has a stable section ID. Plan includes an entry if the file exists in the captured checkout or the selection creates it. Plan and Apply locate the seed's final `##` heading and match list entries by their link destinations. An existing guide link keeps its reader's edits. When a guide disappears, the index removes its stock entry. An edited entry for a missing guide or a missing or ambiguous index heading requires a conflict decision. Catalog documents using the index declare `contribution:markdown-index`.

Guides and indexes are plain Markdown. Opening an earlier comment-marked file for composition produces a complete-file conflict. Skip preserves the file. Override writes the guide or index generated for the current selection. See source `markdown-composition`.

## Contribute unstable Effect APIs

On TypeScript 7, `tsconfig-effect-unstable-apis` merges module names into `allowedUnstableApis` on the `@effect/language-service` plugin. The JSON edit keeps existing entries, removes exact duplicates, and sorts the result. An empty contribution keeps an existing file as-is and uses the workspace template to seed a new file. Plan reports invalid JSON or an invalid plugin shape before Apply when entries need to be added. Catalog documents using this contribution declare `contribution:tsconfig-effect-unstable-apis`.

## Repeat a contribution for connected targets

Set `forEach: <role>` on a module contribution to repeat it in Blueprint edge order. The role must be a [many-target dependency](catalog-definitions.md#connected-target-dependencies). Target contributions cannot repeat. Catalogs that repeat contributions declare `contribution:for-each`.

Within a repetition, `{{stack:dependencyPackage=<module>/<role>}}` names the current connection's package. `{{stack:connectionIdentifier}}` names the connection for paths, shell commands, and TypeScript identifiers. It uses PascalCase, with an underscore before numeric words (`target-2-shop` becomes `Target_2Shop`). A character that cannot continue a TypeScript identifier becomes `_x<hex code point>_` (`a²` becomes `A__xb2_`). An unnamed target uses its kind prefixed with `_` (for example, `_ClientReact`), so it stays distinct from a sibling explicitly named after its kind. Plan rejects identifiers that match ignoring case within a role (`a-b-c` and `abc` produce `ABC` and `Abc`), because files could collide on case-insensitive filesystems. See source `contribution-resolver`.

Repetitions also interpret templates in code fields (`argument`, `value`, `content`, an object `field` name, and import names). These fields stay literal outside repetitions. The protocol rejects `connectionIdentifier` outside `forEach` and a many-target package token outside that role's own `forEach`, including in another module, on a target, or in a literal code field. See source `protocol`.

## TargetContribution

Definition:
Target-scoped contribution value keyed by target key.

Invariants:

- One contribution payload is tied to one target key.

Connected terms:

- `Contribution`, `TargetKey`

In code:

- `TargetContribution`

## ModuleContribution

Definition:
Module-scoped contribution value keyed by target key and module id.

Invariants:

- Captures declarative contribution intent for one module on one target. This is not a VFS overlay.

Connected terms:

- `Contribution`, `TargetContribution`, `ModuleId`

In code:

- `ModuleContribution`

## ContributionTokenContext

Definition:
Token-resolution context used when templating contribution contents.

Invariants:

- Includes target identity fields plus runtime, package manager, TypeScript version, and project name inputs.
- Stack Effect reserves `{{stack:`. Interpolation uses `{{stack:name}}` and conditionals use `{{stack:#if field}}` or `{{stack:#if field=value}}` with `{{stack:/if}}`. Conditions cannot nest. Other braces stay literal.
- Plan and Finalize render contribution paths, file contents, package JSON entry names and values, Finalize commands and working directories, and next steps. The registry checker inspects those fields and uses the same parser as rendering. It rejects unknown directives and malformed syntax before generation.
- Inserted values are literal output. The interpreter does not parse them again.

Connected terms:

- `Contribution`, `StackConfig`

In code:

- `ContributionTokenContext`

## StackConfig

Definition:
Run-level configuration for runtime and toolchain choices.

Invariants:

- Runtime is `bun`, `deno`, or `node` with `pnpm` or `npm`.
- TypeScript version is `6` or `7`; legacy configs without the field resolve to `6`.
- Helper behavior derives runtime and package manager names from runtime shape.

Connected terms:

- `Selection`, `ContributionTokenContext`

In code:

- `StackConfig`, `Runtime`, `TypeScriptVersion`

See the [scaffold lifecycle](../architecture/scaffold-lifecycle.md "implements these contracts").

## Compose environment examples

A target or module can declare an `env-example` entry for its own `.env.example`. Entries identify variables by name. A module can set `whenDependency` to include a key only when its named role resolves to a target with the specified provider module. Plan rejects incompatible defaults for the same name and path. Apply groups related entries under their optional `group` heading and separates groups with a blank line. Use short feature names for headings. A new grouped example opens with a note about copying it to `.env` and keeping credentials out of Git. It adds missing assignments under an existing matching heading or appends a new section, preserving existing text and line endings. Active and commented assignments both count as existing keys. Required secrets use active placeholders. Comments explain details that the key and example value do not convey. Real `.env` files belong to the user. Catalogs using this contribution declare `contribution:env-example`. Grouped entries and entries without an explanatory comment also require `contribution:env-example-group`. See sources `protocol`, `contribution-resolver`, and `env-composition`.

## Gate telemetry contributions

Stack Config accepts a sparse `telemetry` object. The boolean keys `traces`, `metrics`, and `logs` default to false. A module can gate a whole contribution with one named `when` condition. Planning evaluates the guard before expanding `forEach`, resolving imports or composing the target file. Use inline `{{stack:#if telemetryMetrics}}` blocks for optional statements inside a generated file. Registry documents declare `contribution:when` and each referenced `condition:<name>`. See sources `protocol` and `contribution-resolver`.

Flags describe extra instrumentation at generation time. Operational logs and named `Effect.fn` spans remain available. An app configures its own exporter or uses the integration its target supplies. Local Grafana provides a receiver, a UI, and the root `telemetry:up` and `telemetry:down` scripts. Both scripts use the Compose file and helper in `tools/telemetry/`. The helper resolves Compose paths from the workspace root and uses a separate Compose project derived from the workspace directory, with `TELEMETRY_PROJECT_NAME` as an override. It uses a legacy root `compose.telemetry.yaml` when present to preserve existing settings. Editing saved flags affects future planning for the modules being added. To change a previously generated feature, explicitly re-add it and review its Plan.

In the Official catalog, any enabled signal adds the shared export and verification instructions to `.docs/development/telemetry.md` and links the guide from the project index. Each selected signal contributes its own section. Local Grafana, Effect DevTools, and Worker Tracing contribute their own setup instructions when selected. Adding a section preserves existing guide text. See source `official-workspace`.

Select **Browser Chat Telemetry** under AI Chat for each browser app that should observe chat streams. The add-on uses `@repo/observability/Chat` from a shared package and supplies its own client label. The observer records a named span. The metrics and logs flags include their respective additional signals. An AI Chat add preserves the existing chat source. Select Browser Chat Telemetry to install or refresh its observer. See source `browser-chat-telemetry`.

Generated WebSocket presence handlers register the subscriber and capture the initial roster under the same lock. The service numbers changes before publishing them. Both the shared hub and each outgoing queue retain up to 1,000 events. When a subscriber detects a gap, it compares the delivered roster with the current snapshot and skips queued changes already included in that revision. A different connection time for a known client ID signals a rejoin, even when the status is unchanged. Intermediate status transitions can coalesce. Recovered changes use the time of reconciliation. Revisions stay internal to the server.

Select **WebSocket Presence Telemetry** per browser target to use the shared `@repo/observability/Presence` hooks. Metrics count socket open retries and ping timeouts. Logs add the ping timeout warning. Each app supplies its own socket and RPC layers. A WebSocket Presence add preserves the installed socket source. Select its telemetry add-on to install or refresh the hooks. See source `browser-presence-telemetry`.

Select **Chat MCP Telemetry** under Chat MCP Connection on a server or CLI to use `@repo/observability/Mcp`. The observer records MCP preparation outcomes using the selected workspace signals. Its initialization span keeps remote error details out of the trace. Each app owns its connection layer, credentials, and a local observer binding shared by its MCP capabilities. Adding telemetry switches that binding to the shared package, and adding a capability later preserves the existing connection and binding, including those generated before the shared package. See source `chat-mcp-telemetry`.

## Migrate a known composition point

A guarded file contribution can use `existingOnly: true` to inspect an existing file without creating one. On a file protected by `conflictOnModify`, `previousContents` identifies the stock template eligible for an automatic replacement. A different custom file needs an Apply decision. Planning retains the baseline for stale-file checks. Catalogs using these fields declare `contribution:existing-only` and `contribution:previous-contents` respectively.

Set `afterArgument` on a `ts-call-arg` to append to an outer call whose last argument matches the anchor. A repeated add recognizes the same argument already appended to that anchor. A different tail produces a composition conflict. Catalogs using the anchor declare `contribution:after-argument`. With `allowFollowingArguments: true`, a unique anchor can also be followed by custom arguments. Insert the new argument immediately after the anchor and preserve the arguments that follow. This option requires `afterArgument` and the registry capability `contribution:following-arguments`. For the server exporter the anchor is `Layer.launch` in the outer `main.pipe` call, so a customized tracer can be reviewed before Apply.

A `ts-call-arg` can require a sibling variable to call a named function with one of the declared argument lists. Plan compares the TypeScript expressions structurally. Optional named imports identify bindings that must come from a particular module when the call uses them. Plan checks the sibling in operation order, including imports and arguments added by earlier contributions. If the call differs at that point, Plan reports a required-call conflict and Apply enforces the same guard. Catalogs using `requiredCall` declare `contribution:required-call`. Publish compatible CLI and Recipe Builder readers before promoting such a registry.
