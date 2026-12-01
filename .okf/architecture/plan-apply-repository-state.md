---
type: Decision
title: Repository state authority for Plan and Apply
description: Agreed state, freshness, and publication rules for the Plan to Apply handoff.
status: stable
sources:
  - id: plan
    resource: ../../packages/domain/src/Plan.ts
    title: Plan contract
  - id: apply
    resource: ../../packages/domain/src/Apply.ts
    title: Apply contract
  - id: baseline
    resource: ../../packages/scaffold/src/internal/repositoryState.ts
    title: Repository capture, baseline, and freshness checks
  - id: planning
    resource: ../../packages/scaffold/src/Plan.ts
    title: Plan construction
  - id: execution
    resource: ../../packages/scaffold/src/Apply.ts
    title: Apply behavior
  - id: writing
    resource: ../../packages/scaffold/src/internal/atomicWriter.ts
    title: Host writes
generated: { by: codex, at: "2026-11-23T00:00:00+00:00" }
---

# Repository state authority for Plan and Apply

Status: Implemented for Plan, preview, and Apply.

## Problem

Without a repository baseline, Apply could read newer contents when composing a file or overwrite a file that changed after planning. Preview could show a different host state from the one Plan classified. See the [scaffold lifecycle](scaffold-lifecycle.md "describes implemented behavior").

`Plan.baseline` now stores the canonical root and the state of inspected paths. `RepositoryState` captures the relevant paths as text, fingerprints existing text files, and verifies their current state against the baseline. `Planner` checks the capture again before returning. Apply checks the baseline before preparing writes. Apply checks each target and its ancestors again before writing. A stale error reports changed paths and, after partial publication, the paths already written. Preview resolves against an invocation-local VFS snapshot seeded from the contents Plan assessed.

## Decision

### Bind Plan to its repository and captured state

- A host Plan belongs to one canonical repository root. An alias resolving to that root is valid; another root is invalid even when its relevant files match. Planning must also work before the root exists, using the canonical existing parent and intended path to identify it.
- Plan records the type of every path planning inspected, including missing paths, ancestors, unchanged outcomes, and paths later skipped by an Apply decision. Existing text files use cryptographic content fingerprints. The serializable Plan does not contain copies of existing user files.
- Explicit planning paths remain in scope even when `.gitignore` matches them. Timestamps and permissions alone do not make a Plan stale. A file changed and restored before validation is acceptable when its checked type and contents match the recorded state.
- A symlink within the relevant paths, a non-text file, or a special entry makes planning fail clearly. A symlink used only as an alias to the repository root is resolved to the canonical root.

### Preserve package ownership

- Discover package roots under `apps` and `packages` through grouping directories. Stop at each `package.json`; manifests and symlinks inside an existing package are content rather than additional owners.
- Ignore hidden grouping directories and `node_modules`. Reject symlinks encountered while searching grouping directories, including dangling links.
- Reject distinct owners with colliding npm names or equal, case-aliased, or ancestor directory paths. For each Blueprint target, Plan uses the directory of the existing owner with the exact generated package name, or the suggested directory if the name is absent. Apply checks ownership before writing. Finalize derives directories from the same captured owner inventory as Plan. Repository paths use canonical root-relative POSIX spelling, with `.` reserved for the workspace root.
- Name-based placement applies to Blueprint targets. The TypeScript config package is currently emitted by workspace contributions at `packages/config-typescript`.
- Record the discovered roots in `Plan.baseline.packageOwners` and recheck them during Apply. Validate final root manifest writes together before any file is written; ignore owner-internal fixture manifests using the same boundary rule.

### Resolve captured state and check drift before publication

- Planning rechecks its capture before returning a Plan. This detects a change observed during capture; it does not make the host filesystem transactional.
- Dry run renders the captured state. Changes on disk after capture do not affect Resolve. Host Apply rejects a stale Plan and requires replanning. A Plan is stale after its successful Apply changes the repository.
- Before the first Apply write, compare every captured path with the current repository. Report every detected difference by path and change kind, without file contents. Detected preflight drift causes no Apply writes.
- Recheck each path before its write. If a later check detects drift, stop remaining writes, preserve the changed file, and return a typed stale error with the partial Apply result. The CLI should state what was already written and tell the user to replan.

### Keep host publication guarded

For `add`, the user approves the resolved file list before host publication. Publication uses the exact resolved files and checks the captured checkout identity and full baseline, including skipped paths. It publishes owner manifests first and rechecks each destination and its ancestors before staging and again before publishing. Creates use an exclusive hard link. Replacements use rename and preserve the existing file's ordinary read, write, and execute bits.

Publication stops at the first drift or write failure. The error lists landed writes, changed or failed paths, unattempted writes, and directories left behind. A cleanup failure reports the staging directory and any file that already landed. Finalize follows successful publication.

Replacement checks and rename are separate operations. The filesystem API uses paths, so a concurrent ancestor rename can also move staging out of reach of cleanup.

## Limits

The final check and the actual write are separate operations. Another process can change a file between them. Writes also remain per file, so an execution failure can leave a partial result. This decision does not promise a repository-wide transaction.

Configuration written after Apply and commands run after Apply have their own lifecycle contracts. The repository state rule here covers Plan, preview, and Apply, not those separate actions.

## Evidence required for implementation

- Modify, delete, or create a relevant path after planning. Preview must render the captured state. Apply must reject stale input and leave the host unchanged. Cover composed and authoritative outcomes, missing paths, ancestors, unchanged paths, and skipped conflicts.
- Apply the same Plan through a canonical alias and try it against an unrelated root with identical relevant contents. Preserve greenfield planning for a root that does not exist yet.
- Preview an incremental add, edit a host file, then attempt Apply. The host edit must survive. A file restored to its captured state must be accepted.
- Change a later path after preflight but before its write. Apply must stop, preserve that path, report previous writes, and avoid subsequent writes.
- Reject relevant symlinks, non-text files, and special entries during planning. Verify that Plan and stale errors do not expose original file contents.
