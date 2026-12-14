---
type: Decision
title: Catalog distribution and freshness
description: Accepted boundaries for mutable remote catalogs, cached data, configuration schemas, and declarative composition.
status: stable
sources:
  - id: definitions
    resource: ../../packages/domain/src/Catalog.ts
  - id: service
    resource: ../../packages/catalog/src/Catalog.ts
  - id: config
    resource: ../../packages/domain/src/StackConfig.ts
  - id: schema-export
    resource: ../../apps/cli/src/commands/schema.ts
  - id: loader
    resource: https://github.com/lloydrichards/stack-effect/issues/271
  - id: publication
    resource: https://github.com/lloydrichards/stack-effect/issues/272
  - id: composition
    resource: https://github.com/lloydrichards/stack-effect/issues/249
  - id: loader-code
    resource: ../../packages/scaffold/src/Catalog.ts
  - id: registry-release
    resource: ../../apps/docs/REGISTRY-DEPLOYMENT.md
  - id: registry-routing
    resource: ../../apps/docs/vercel.json
  - id: labs
    resource: ../../catalogs/labs/src/service.ts
  - id: qualification
    resource: https://github.com/lloydrichards/stack-effect/issues/275
generated: { by: codex, at: "2026-12-14T10:48:07+01:00" }
---

# Catalog distribution and freshness

Status: Implemented.

## Separate content delivery from engine releases

Serve the official catalog as a Stack Effect-owned JSON document at `https://stack-effect.lloydrichards.dev/registry/v1/catalog.json`. The docs origin hosts public assets; `public` is a build-source directory and is not part of the URL.

The v1 path identifies a protocol family, not an immutable content release. New definitions and template fixes may replace the document while preserving existing identifiers and supported interpreter operations. A catalog source move preserves the ID but changes which source must supply it. During beta, keep one public registry path. Breaking interpreter changes require an explicit release and an actionable compatibility failure.

`barrel-export` is the one operation removed from v1 without a new protocol path. No third-party catalog used it, and Official and Labs stopped emitting it in the same change. A document that still contains it no longer decodes; see the [contribution contract](../domain/contributions.md "records the barrel-export removal"). The removal shipped with the matching documents and CLI.

During beta, v1 adopts explicit `target: "self"` for module and capability dependencies. Catalog authors must replace dependencies that relied on same-kind rebinding with `"self"`. An identity now always addresses the named target or the kind’s default when its name is empty. Official and Labs publish the migrated definitions together. CLI versions from before this change cannot decode documents containing `"self"` and must be upgraded. The `stack-effect schema` JSON output also replaces `targetKind` and `targetName` with `target` for module and capability dependencies. The value is either `"self"` or an object with `kind` and `name`.

The v1 registry now requires `syntax:stack-template`. It marks the shared grammar described in the [contribution contract](../domain/contributions.md). New clients require the capability even for catalogs without directives, and previous clients reject it. Rebuild third-party catalogs with the matching authoring release before using them with the new CLI.

Many-target dependencies and repeated contributions add the `dependency:connected-target:many` and `contribution:for-each` capabilities. The Labs MCP UI uses both. Upgrade the CLI and authoring package before consuming or publishing definitions that use them. See the [connected target contract](../domain/catalog-definitions.md#connected-target-dependencies).

The `contribution:tsconfig-effect-unstable-apis` capability lets workspace modules merge the Effect allow-list in generated TypeScript 7 projects. Release the matching CLI and authoring package before promoting registry documents that declare the capability. Earlier clients reject those documents.

The official project guides require `contribution:markdown-section` for their content and `contribution:markdown-index` for installed links. The v1 catalog encoder retains the guide marker in index templates so older readers can consume newly published registries. New readers still accept `previousParagraphs` on published v1 definitions and convert marked catalog templates to plain Markdown before planning writes. Existing project files with markers use the normal file conflict flow. See [shared Markdown guides](../domain/contributions.md#share-a-markdown-guide).

The Official catalog uses `contribution:create-only` to seed files without overwriting installed copies. CLI 0.29.0 and Recipe Builder request `/registry/v1/catalog.json?capability=create-only`. The same path without the query serves a baseline generated from the same definitions. Baseline seeds use `conflictOnModify` so existing edits require a file conflict decision. Telemetry add-ons that rely on replacing a dependency's seed appear only in the create-only variant. The release checks the two responses against their build assets and exercises the generated baseline with the minimum supported CLI, currently 0.28.0. Keep that minimum independent of package releases. When a new required interpreter operation cannot be represented safely in the baseline, make an explicit compatibility decision before publishing it at the default URL. Variants keep separate validators and cache entries. During an outage, the new client can still use a valid cached unqualified Official catalog and reports it as stale.

Before promoting a registry with guarded contributions, release the compatible CLI and Recipe Builder and rehearse the previous CLI against the candidate. In the issue #587 rehearsal, CLI 0.26.1 rejected the candidate at a module contribution’s `when` field during an unrelated `add`. Users of that release must upgrade the CLI. The server exporter also requires a successful hosted 200/429 walkthrough before its first release.

The docs production deployment is staged by the release workflow. After validating the staged assets and publishing the matching npm packages, CI promotes that deployment to the existing public URLs. See the registry deployment runbook (source `registry-release`) for setup and recovery.

Do not require catalog semver, a historical-content archive, a catalog lockfile, or a downloaded catalog committed to each project. Older `stack.effect.json` files use the official source as an internal default. A content digest identifies loaded bytes and detects cache corruption; it does not authenticate the publisher or promise that those bytes remain downloadable.

This trades cross-date reproducibility for a simpler publishing and user-update model. The same inputs can produce different output after a template update. Claims of deterministic behavior therefore include the loaded catalog in their inputs.

## Publish experimental examples as an opt-in extension

Build Labs from `catalogs/labs` and publish it at `/registry/v1/labs.json`. It declares `requires: ["official"]`. The CLI defaults to the official source. `--catalog official --catalog labs` also selects Labs and saves its URL as a custom source. A fresh Recipe Builder session selects both sources using the same-site Labs URL. Saved links use the current recipe parameters and carry their catalog sources. Selecting a module published in Labs requires the Labs source. If Labs fails to load with Official selected, the Builder offers an explicit way to continue without Labs. The same Finalize consent rules apply to Labs as to other custom sources.

The pilot includes the new queue example and moves the published browser worker, managed chat runtime, and Web Fetch IDs to Labs. Existing projects that use a moved ID add Labs to their saved source set. Web Fetch requires the official chat service and is selected directly on the AI package. The official chat service has no dependency on Labs.

Publish both documents together. The v1 composer rejects duplicate IDs, so an older official document that still contains a moved ID must be revalidated before it can compose with Labs. Keep dependent Labs modules in the same document.

## Keep one catalog throughout an operation

Load and validate the catalog before catalog-dependent selection, planning, configuration writes, Apply, or Finalize execution. Provide the same decoded catalog throughout a CLI command or Recipe Builder session. Network activity must not independently replace definitions between stages.

Selection remains user intent. Blueprint resolves dependency closure. Plan describes repository-aware outcomes, and Apply executes its intent. Distribution does not change those boundaries. Finalize collects scripts from the same catalog used to plan the operation.

A new command or session attempts current content. A running operation keeps its catalog even if the server changes. Shared recipe links carry choices rather than a frozen catalog; reopening them can produce different output, and unresolved choices must be reported explicitly.

Local authoring and production consumption are separate compositions. Repository authoring uses the local authoring definitions, built from `catalogs/official` source, so edits are visible before publication. Production clients must not import the local authoring definitions through a hidden bundled fallback. The author catalog in `catalogs/author` is a separate published catalog, not these definitions.

## Use cache fallback for outages, not invalid content

Persist the last validated document per source outside project repositories. Try fetching or revalidating it on subsequent use. Recheck cached integrity and compatibility with the installed engine before accepting it.

When transport or a transient server failure prevents loading current content, use a valid compatible cached document with a visible warning that names its source and last successful validation time. If neither network nor cache supplies a usable document, fail clearly. A cold installation requires internet. Cache eviction can make a later installation effectively cold again.

Malformed successful responses, unsupported protocols/capabilities, and permanent source errors must remain actionable failures. Do not conceal a publication or authorization problem behind stale content. Never overwrite the last good entry with invalid data. Cache age alone does not make a compatible document unusable under the accepted outage policy.

Cache writes must not expose partial documents. A failed persistence attempt after a successful fetch need not invalidate the current operation, but the user must know that later offline reuse may be unavailable. CLI warnings must preserve machine-readable stdout; browser fallback must remain visibly distinguishable from current data.

## Keep editor schemas separate from runtime interpretation

Publish `https://stack-effect.lloydrichards.dev/schemas/v1/stack.effect.schema.json`, generated from the canonical `StackConfig` contract. New configs include optional `$schema` editor metadata, and old configs without it remain valid.

The installed CLI validates using its own domain schema. It does not fetch an arbitrary config `$schema` URL to decide what code to execute or which fields it can interpret. Updating the hosted JSON Schema cannot add runtime behavior to an older CLI.

Do not freeze independently evolving catalog IDs into the configuration schema as exhaustive enums. Validate catalog selections against the loaded catalog. Keep protocol compatibility, editor metadata, content identity, and generated-project runtime compatibility distinct.

## Preserve declarative composition across sources

Composition across sources follows the [source selection decision](catalog-source-selection.md "defines composition, provenance, and script consent"): definitions stay declarative, collisions are errors, source names give provenance rather than precedence, and loading any custom source requires consent for every Finalize command.

## Keep filesystem artifacts separate from catalog meaning

VFS remains useful for isolated generated workspaces, previews, and optional compiled artifacts. A filesystem snapshot does not preserve the intent of independent modules editing the same JSON, TypeScript, or JSX location. Keep semantic contributions authoritative even if a future transport packages literal assets differently.

See [catalog architecture](catalog.md "describes the current composition model"), [distribution research](../research/catalog-registry.md "provides evidence and alternatives"), and [compiled profiles](../research/compiled-catalog-profiles.md "separates generated output from definitions").

## Alternatives not selected

- Exact content pins and immutable release archives provide stronger fresh-clone reproduction, but require ongoing retention and update management.
- Committing downloaded catalogs makes reproduction independent of the host, but adds payloads to every project.
- Always failing during an outage avoids stale content but sacrifices availability despite a usable cache.
- Silently serving stale or bundled definitions obscures which catalog generated the result.
- VFS snapshots as the public catalog protocol couple compatibility to a filesystem codec without replacing semantic definitions.

The JSON round-trip, controlled CLI and browser generation tests, and deployed HTTP and Chromium checks of both assets, conditional requests, CORS, and missing-path responses support the official-source implementation. A compatible catalog description update reached production without a CLI release. These checks establish behavior for the tested catalog and deployment; future protocol changes still require a separate decision and qualification.
