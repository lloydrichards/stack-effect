---
type: Architecture
title: Scaffold lifecycle
description: Current domain boundaries and filesystem ownership in Stack Effect.
status: stable
sources:
  - id: plan
    resource: ../../packages/scaffold/src/Plan.ts
    title: Plan construction
  - id: plan-assessment
    resource: ../../packages/scaffold/src/internal/planAssessment.ts
  - id: apply
    resource: ../../packages/scaffold/src/Apply.ts
    title: Apply preparation and execution
  - id: workspace
    resource: ../../packages/scaffold/src/internal/capturedPlan.ts
    title: VFS capture and resolution
  - id: recipe
    resource: ../../packages/scaffold/src/Apply.ts
    title: Recipe preview
  - id: write
    resource: ../../packages/scaffold/src/internal/atomicWriter.ts
    title: Host write behavior
  - id: pipeline
    resource: ../../apps/cli/src/service/ScaffoldPipeline.ts
    title: CLI lifecycle
  - id: cli-storybook
    resource: ../../apps/cli/.storybook/main.ts
    title: CLI Storybook configuration
  - id: cli-workflow
    resource: ../../apps/cli/AGENTS.md
    title: CLI development instructions
  - id: exports
    resource: ../../packages/scaffold/package.json
  - id: finalize
    resource: ../../packages/scaffold/src/Finalize.ts
  - id: loader
    resource: ../../packages/scaffold/src/Catalog.ts
    title: Catalog loading and composition
  - id: services
    resource: ../../apps/cli/src/services.ts
    title: CLI command service layer
  - id: contribution-resolver
    resource: ../../packages/scaffold/src/Plan.ts
  - id: readme-contract
    resource: ../../packages/scaffold/test/Apply.test.ts
generated: { by: codex, at: "2026-12-13T18:40:15+01:00" }
---

# Scaffold lifecycle

Selection records user intent. Blueprint resolves dependencies. Plan describes repository-aware outcomes and conflicts. Apply adds explicit decisions only for conflicted paths. VFS state does not replace these domain values.

The catalog is loaded before Selection. A CLI command resolves its catalog sources, loads and composes them, and only then builds the services that resolve Selection, Blueprint, Plan, Apply, and Finalize. Every stage reads that one `CatalogReader`, as the [distribution decision](catalog-distribution.md "keeps one catalog per operation") requires. [Catalog loading](catalog-loading.md "loads the catalog first") describes the loader and caches.

Plan captures relevant paths, ancestors, and the root through `RepositoryState`. The serializable Plan contains outcomes and a baseline with the canonical root, path types, and SHA-256 fingerprints. `Planner.capture` seeds an invocation-local VFS snapshot from the same text contents that Plan assessed. The CLI dry run also captures `stack.effect.json` when it exists.

Resolve opens a fresh overlay of that snapshot, validates exactly one decision per conflict, composes files, and checks prospective package owners. The CLI dry run supplies skip decisions and renders the resulting changes, optionally with file contents. Recipe Builder starts from an empty repository, uses the same Resolve, and appends encoded configuration to its existing response. Finalize preview lists candidate commands without spawning processes.

Host Apply checks every baseline path before preparing composition or writing. It uses the same composition logic with a host reader. Each write checks its target and ancestors again, then stages the file like publication: creates use an exclusive hard link, and replacements use rename and keep the existing mode. A later stale check stops remaining writes and reports the partial result. Other execution failures are collected while later writes continue.

The [repository state decision](plan-apply-repository-state.md "defines the implemented handoff") records the freshness rule. The [staged workspace research](../research/staged-workspace.md "addresses consistency gaps") proposes a shared foundation. The [validation research](../research/virtual-validation.md "examines host execution") retains the external-tool boundary.

## Service ownership

`BlueprintResolver` validates Selection and resolves target/module dependency closure through CatalogReader. Blueprint contains identities and dependency edges, not file contributions. The CLI commands `create`, `init`, and `add` resolve Blueprint once per scaffold attempt and pass it to `ScaffoldPipeline`. For `create` and `init`, `ScaffoldPipeline` writes `stack.effect.json` after Apply completes without a failed write and before Finalize. A user-approved skip still allows a config write. If Apply is declined or fails, a new project has no config and a re-init keeps the previous one. If the configuration write itself fails, the pipeline reports the landed files and does not run Finalize. `add` never rewrites the configuration.

The CLI uses one preparation operation to build the Plan and derive candidate Finalize scripts from its baseline. The `plan` command and the scaffold pipeline both propagate preparation failures. The write path prepares scripts before Apply and uses the same candidates when it requests consent after Apply. Its next steps use the Apply result: creating the root package manifest yields project setup guidance, while other successful writes yield the configured development command. Both include next steps from the resolved catalog.

`Planner` resolves contributions, compiles planning intent by path with `PlanningIntent`, loads relevant repository state, and classifies outcomes with the pure `PlanAssessment` module. Outcomes are complete contents or base contents plus composition operations. Classifications are create, modify, unchanged, or conflict. An existing composed file is unchanged when composing it onto its current contents reproduces them. Plan reports missing TypeScript call, object, and JSX composition anchors as conflicts. A separate composition failure can remain a modify outcome for Apply to report. Plan compares text after removing one leading byte order mark. Markdown section insertion preserves that mark in preview and on disk. A conflicted path can have multiple diagnostics but receives one ApplyDecision. Guarded file replacements report a complete-file conflict. Dependency conflicts record the required declaration and the existing declaration when it is a version or range. Existing URL and file declarations stay out of the diagnostic.

When a new target uses the Effect release pinned by the workspace seed, Plan checks the existing package manifests for older exact Effect pins and checks the shared platform override used by the package manager. For npm, Plan also checks the seed's scoped overrides for dependencies of the new target. A mismatch fails planning with the manifest edits needed before retrying.

Plan recognizes the previous stock Vite+ root `dev` script by its exact command. Apply can upgrade that script in the same manifest write that registers new workspaces. A customized `dev` script still requires a conflict decision. [^plan-assessment]

The CLI rejects required dependency conflicts before Apply in interactive and automatic modes. Other conflicted paths retain explicit override or skip decisions. This policy stays in `ScaffoldPipeline`; Plan remains policy-free.

`Applier` prepares skip, authoritative-write, or composed-write actions. The pure `Composition` module routes JSON, TypeScript, and Markdown operations to their respective composers. `AtomicWriter` enforces create, modify, or override expectations at each path. These internals should not become caller-owned policy.

The CLI renders the Blueprint, Plan, and a diff of the proposed content when it asks how to resolve a file conflict. Both sides of the diff come from the captured Plan. A complete-file conflict offers to replace the entire file, and Plan includes the Markdown composition error when one caused the conflict. RecipeResolver resolves recipe inputs. RecipePreviewer produces the builder preview.

For terminal UI review, the CLI workspace runs its own Storybook with the Effect Boxes framework. Stories feed fixture data into CLI renderers and prompts so reviewers can inspect output and exercise keyboard input without running the scaffold operation.

## Generated READMEs

Contribution resolution derives the workspace inventory and initial scaffold recipe from the resolved Blueprint. The recipe includes resolved target identities and attached modules, including selected providers. The root README describes the starting project. Target READMEs use the resolved target's identity and modules.

Official README contributions create missing files and classify differing existing contents as conflicts. A skip decision preserves an edited README. Replacing it requires an explicit override, so the root recipe is intended as a record of initial scaffolding. The [authoring guide](../guides/catalog-authoring.md "documents README tokens") lists the tokens used by these templates.

## Finalize ownership

`Finalizer.scripts` returns the ordered scripts as data, for both preview and execution. The caller selects scripts, runs each with `Finalizer.executeScoped` in a scope it owns, and collects results. Catalog scripts are deduplicated by source, workdir, and command. The source is part of the key, so a custom script can never stand in for an official one. Finalize-phase scripts precede config-derived install, lint, and format commands; post-finalize scripts follow them. Lint and format commands depend on configured tools, not only Biome. On Windows, scripts run under `cmd.exe`, so `scripts` refuses a script whose substituted names or paths need shell quoting.

When Apply reports a failed write, the CLI reports the partial result, exits with a failure, and does not offer or run Finalize scripts. An explicit skip is a valid Apply decision. Without failed writes, the CLI applies the usual script consent policy and reports explicitly skipped conflicts before running scripts. Next steps are available even when there are no selected scripts.

The CLI owns trust decisions, as the [source selection decision](catalog-source-selection.md "gates Finalize scripts by source") defines them, as well as skipped-script handling, conflict reporting, and assembly of FinalizeReport. A report contains executed success/failure results, skipped scripts, unresolved conflicts, and next steps. Output streams are separate from those structured results.

See [lifecycle terms](../domain/lifecycle.md "defines domain values"), [planning contracts](../domain/planning.md "defines conflicts"), and [catalog architecture](catalog.md "supplies definitions").
