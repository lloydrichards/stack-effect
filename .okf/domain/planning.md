---
type: Contract
title: Planning and conflict terms
description: Domain definitions and invariants for planning and conflict terms.
status: stable
sources:
  - id: source-1
    resource: ../../packages/domain/src/Plan.ts
  - id: source-2
    resource: ../../packages/domain/src/Apply.ts
generated: { by: codex, at: "2026-12-12T18:15:00+01:00" }
---

# Planning and conflict terms

## Captured Plan

A Plan paired with the invocation-local VFS snapshot used by Resolve. The serializable Plan retains the expected path types and fingerprints in its baseline. Resolve uses the captured file contents and one decision per conflict.

## CompositionOperations

Definition:
Array of tagged operations for composing JSON, TypeScript, or Markdown files.

Invariants:

- Operations are tagged unions with `_tag` and `fileType` discriminators.
- `fileType` groups operations by format for type-safe filtering.
- Markdown guides use [`markdown-section`](contributions.md#share-a-markdown-guide) to add a missing section to a page.
- A `markdown-index` operation records which linked guides exist in the captured checkout or are being created by this Plan. See the [guide index contract](contributions.md#share-a-markdown-guide).
- JSON operations: `json-pkg-exports`, `json-pkg-deps`, `json-pkg-scripts`.
- TypeScript operations: `ts-add-import`, `ts-append-call-arg`, `ts-object-field`, and `ts-jsx-slot`.
- Composition behavior depends on the operation. Check the composer tests for duplicate handling and missing AST targets; do not assume every operation silently skips duplicates.
- Composition errors flow through Effect error channel as typed tagged errors.

Connected terms:

- `Plan`, `ComposedOutcome`

In code:

- `CompositionOperation`, `CompositionOperations`, `JsonCompositionOperation`, `TsCompositionOperation`

## ApplyDecision

Definition:
Per-path conflict policy used at apply time.

Invariants:

- Decision values are constrained to `override` or `skip`.

Connected terms:

- `Plan`, `Apply`

In code:

- `ApplyDecision`

See the [scaffold lifecycle](../architecture/scaffold-lifecycle.md "implements these contracts").
