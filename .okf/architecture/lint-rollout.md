---
type: decision
sources:
  - resource: ../../.codex/config.toml
  - resource: ../../.codex/lint-edit.mjs
  - resource: ../../.oxlintrc.json
  - resource: ../../.agents/skills/jev-review/SKILL.md
  - resource: ../../tools/jev/rules.json
  - resource: ../../tools/jev/main.mjs
  - resource: ../../tools/jev/automatic.mjs
  - resource: ../../tools/jev/revision.mjs
  - resource: ../../tools/jev/review.mjs
  - resource: ../../.github/workflows/jev.yml
  - resource: https://github.com/lloydrichards/effect-atproto/blob/2c4411cc3ccc8d053d5d1d7ff26e1cab14cd165e/.github/workflows/jev.yml
  - resource: https://github.com/lloydrichards/effect-atproto/tree/2c4411cc3ccc8d053d5d1d7ff26e1cab14cd165e/tools/jev
  - resource: https://developers.openai.com/api/docs/guides/decisions
  - resource: ../../tools/oxlint/shape.mjs
  - resource: ../../tools/oxlint/service-keys.mjs
  - resource: ../../tools/oxlint/catalog.mjs
  - resource: https://github.com/lloydrichards/effect-atproto/blob/b1cc3bb2f143dcc7d140d175e370dbf83369b971/tools/oxlint/service-keys.mjs
  - resource: ../../packages/config-typescript/base.json
  - resource: ../../catalogs/official/templates/workspace/packages/config-typescript/base.json
  - resource: ../../catalogs/official/templates/workspace-quality-oxlint/oxlint.rules.txt
  - resource: ../../catalogs/official/templates/workspace-monorepo-vite-plus/vite.config.ts
  - resource: https://github.com/Effect-TS/effect-days-2026-workshop/blob/cb92574cd03a7605c05388e777ee29f29ee77714/.oxlintrc.json
  - resource: https://github.com/Effect-TS/effect-days-2026-workshop/blob/cb92574cd03a7605c05388e777ee29f29ee77714/tsconfig.base.json
  - resource: ../../package.json
  - resource: ../../.github/workflows/check.yml
  - resource: ../../.github/workflows/e2e-cli.yml
  - resource: ../../.github/workflows/publish.yml
  - resource: ../../.github/actions/release-validation/action.yml
  - resource: ../../.agents/TASTE.md
  - resource: ../../apps/docs/AGENTS.md
  - resource: ../../apps/docs/STORYBOOK.md
  - resource: ../../tools/oxlint/anti-slop/UPSTREAM.md
  - resource: ../../tools/oxlint/anti-slop.json
  - resource: ../../tools/oxlint/generated-catalog.json
  - resource: ../../apps/cli/e2e/language-service.test.ts
  - resource: https://github.com/dmmulroy/anti-slop/tree/63dbb09f73438e550a6991dc6d778f979ffbf183
  - resource: https://github.com/foldkit/foldkit/blob/@foldkit/oxlint-plugin@0.15.1/packages/oxlint-plugin-foldkit/src/rules/keyed-required-for-mapped-rows.ts
  - resource: https://github.com/foldkit/foldkit/blob/@foldkit/oxlint-plugin@0.15.1/packages/oxlint-plugin-foldkit/src/rules/no-impure-call-at-decision-time.ts
---

# Repository lint policy

## Run lint

`bun run check` checks formatting, runs Oxlint and Fallow, then type-checks every workspace with a type-check task. Oxlint warnings and errors both fail the check. Use `bunx oxlint --threads=1 packages/scaffold/src` to check a smaller scope with the same config.


The required PR `Check` job and the Release validation job use the same action on Ubuntu 24.04. The action validates the OKF knowledge bundle, runs `bun run check`, installs Playwright’s Chromium build, runs the full repository test suite, and builds the repository. Release runs that validation again on `main` before versioning or publishing. Browser jobs rely on the Chromium system libraries in the Ubuntu 24.04 runner image. Version PRs also check the catalog starter and generated CLI reference.

The Codex post-edit hook runs the same Oxlint configuration on the JavaScript and TypeScript files touched by a patch. The full check covers cross-file changes, formatting, Fallow, and types before review.

Fix a rule's existing violations when enabling it as an error. Explain a necessary exception at the reported line. Remove its directive when the underlying finding is fixed. Oxlint fails on unused disable directives. The config owns rule severity and file scope, and the coding taste guide explains how to apply the conventions.

The repository's shared TypeScript config lists accepted unstable Effect APIs in `allowedUnstableApis`. Use exact `package/module#export` entries for repository code.

## Advisory JEV review

Use the `jev-review` skill for judgments about Effect boundaries, design and tests. `bun run lint:jev --base <parent> --head <tip> --json` lists questions for changed TypeScript files and functions. Without a head it includes the working tree and untracked sources. Limit a pass with `--file` or `--rule`. Fixture and template directories are outside the review.

The CLI reads local Git data and emits questions without source text. A reviewer reads the corresponding revision and supplies a JSON array of answers with `--scores <path>`. Each answer pairs a question ID with a probability from 0 to 1. IDs depend on the file contents, path, scope, anchor and question. The CLI rejects stale or duplicate answers and counts missing answers separately. Scores at or above the cutoff produce warnings. Local review and required CI checks run offline without model credentials.

### Automatic PR reviews

Add `OPENAI_API_KEY` as a repository Actions secret with access to OpenAI Decisions. GitHub supplies the token for checks and PR comments. Keep JEV advisory and outside required branch checks. The workflow starts alongside `Repository checks` once installed on the default branch. It reviews a single open, same-repository PR per run, skipping forks and automatic Dependabot runs.

The reviewer runs default-branch tooling. It reads regular Git blobs from the PR head and selects changes against the merge base. It previews the manifest without credentials. Before scoring and publication, automatic reviews verify that the PR remains open with the same head, target branch and merge base. Manual reviews require the exact approved revisions. Only the explicit send step receives the key. Each paid request sends one complete eligible TypeScript file, its path and scoped questions to `gpt-6-luna`. JEV skips files over 64,000 characters or 400 questions, reports them as incomplete and continues reviewing the other files.

Automatic reviews reuse complete numeric scores for matching snapshots within the PR. They send up to six batches of ten uncached files with two requests in flight. The next batch waits for usage and stops if costs are unknown or the estimated total reaches $0.25. This is a soft limit because the current batch can exceed it.

The PR head check and a single updated summary report coverage, warnings, estimated cost and incomplete reviews. Up to ten new inline comments point to additions. A base change can mark previous coverage outdated. Push a new revision or dispatch **Advisory JEV review** on the default branch with the PR number, full base and head SHAs and the exact JSON from `bun run lint:jev --base <base> --head <head> --automatic --json`. This preview is offline. Dispatch authorizes a fresh paid review.

The local questions retain the 26 rule IDs and cutoffs from [effect-atproto at b1cc3bb2](https://github.com/lloydrichards/effect-atproto/blob/b1cc3bb2f143dcc7d140d175e370dbf83369b971/tools/jev/Rules.ts), based on [K-Mistele/anti-slop](https://github.com/K-Mistele/anti-slop/tree/82550e3682368fc31b4490c3891f6c6c8e07436c). The prompts are specific to this repository. Oxc selects function ranges and the lint ratchet supplies changed lines.

## Incremental coverage

Use the `ratchet-anti-slop-rule` skill to expand enforcement and `maintain-anti-slop` to change plugins. Run `bun run lint:audit --json` for full-file counts per owner, including zeros. Use `bun run lint:ratchet --rule anti-slop-effect/no-manual-tagged-union --area catalog` for locations. The audit checks the shared profile independently of repository overrides, excluding ignored paths. Findings are informational. Invalid filters, empty or incomplete scans and malformed reports fail.

The repository config owns promotion. Wrapped rules can use `mode: "changed"` while an area is being cleaned. They check edits against the merge base with `ANTI_SLOP_BASE` (default HEAD), including untracked files, and check every line on Git failure. Use one Oxlint worker to limit concurrent Git processes. Use the immediate parent SHA on a stack. Remove the option when the area is clean. Generated output always uses full files. `bun run lint:rules` checks plugin types, registration and paired examples during lint. Native rule examples run against the real root configuration in a temporary project so file scopes and plugin aliases are exercised. Named Effect functions and throws in generators are now checked across the repository.

The manual tagged-union and tag-comparison rules check complete files across the repository, including optional access to `_tag`. Two consecutive literal comparisons on the same value in a ternary chain require Effect Match even if a later case uses a named constant. For a single variant, prefer its schema guard or use `Predicate.isTagged` when no guard is available. Tests can still assert a serialized tag with `assert.strictEqual`. Use existing domain types for catalog variants and `Data.TaggedEnum` for private states.

## Policy integrity

`bun run lint:integrity` compares the working tree with the merge base of HEAD and `ANTI_SLOP_BASE`. The default is HEAD. Set the variable to the immediate parent SHA to include committed changes. PR and release validation fetch history and run the comparison independently before the package scripts. Missing history fails validation.

The comparison reads JSON and TypeScript project files with comments from Git without executing earlier code. It covers the base and Vite presets, workspace projects and author declaration build. A project can explicitly enable stricter checks. Removing a protected flag can change an inherited setting and requires review. It protects explicit Oxlint scopes and options, Fallow exclusions, check scripts, TypeScript project inputs and strictness. The comparison resolves the final shared preset relative to the repository, audit and generated catalog configs so local assignments cannot silently narrow inherited rules. A full-file error set globally or inherited from the shared profile can replace an identical scoped rule when no override still configures it. The comparison accepts enabling string array checks globally and rejects overrides that restore the exemption. New override assignments must preserve the global options and all earlier overrides for the same rule, even when their globs look disjoint. The comparison accepts equal or lower nesting limits in numeric or object form and recognizes rule aliases, including package-qualified TypeScript rules. When legacy aliases coexist, Oxlint applies the last spelling. An earlier error setting cannot justify deleting a scoped rule if the last alias turns it off. An unchanged full-error override may drop its exclusions. Changes to preset order or membership require review because inherited overrides can alter file coverage. Other changes to existing options or override scopes need a reviewed comparison and regression example. Plugin implementations, workflow changes and inherited preset contents still need review.

Effect uses a string key to look up a service at runtime. The integrity check follows direct Effect imports of `Context.Service` and `Context.Reference` in app, package and catalog source and scripts. Give each top-level declaration a unique, nonempty string literal. The check also covers parameterless arrow factories such as the author registry. It compares the same declaration name in the same file against the PR base. Review moves, renames and indirect factory calls separately.

`bun run lint:directives` parses comments in repository sources. Limit lint exceptions to the affected line with a rule name and a reason after ` -- `. Oxlint checks TypeScript directives across the repository. Explain negative type tests with `@ts-expect-error`. Generated code has separate checks.

## Rule selection

The repository uses the Effect strict preset and enables Oxlint’s correctness, suspicious, and performance categories as errors. It keeps explicit type-aware checks for misused promises and non-exhaustive switches. The category defaults also apply to plugins enabled in a file override. CI and the Codex edit hook use type-aware lint with nested configs disabled.

The shared TypeScript config checks unused locals and parameters and requires explicit ambient type packages. Workspaces that use Node, Bun, or Vite globals declare those types in their own config. Effect checks reusable functions using the workshop’s inferred-span and untraced variants. Stack Effect uses bundler module resolution and checks each workspace through Turbo.

The docs app uses the automatic JSX runtime. Storybook stories can import their own virtual source through a Vite query. CSS imports load styles for their side effects. The React scope uses `react/exhaustive-deps`; the additional dependency rule diagnoses deliberate reruns when the selected path changes. With the pinned Oxlint type checker, `typescript/no-unsafe-enum-assignment` also reports ordinary string keys on Effect’s tagged-union guards. Recheck that rule when updating the checker.

## Repository-wide checks

| Area | Convention |
| --- | --- |
| Input boundaries | Decode untrusted input at the boundary. Use typed parameters and returns after decoding. Keep `unknown` where decoding, a foreign callback, or a deliberately malformed fixture requires it. Explain local exceptions. Use typed values in open dictionaries, including the fields an operation reads from existing configuration. |
| Types and imports | Reject explicit `any`, aliases for `unknown`, broad `object` inputs, chained assertions, and unnecessary widening or reflection. Use a specific call signature for callbacks. Combine compatible overloads, omit default type arguments and remove duplicate or redundant union and intersection members. Guards and schema decoders narrow types. Give an intentional assertion a nearby `SAFETY` comment. Cover every case in a switch over a union. Use `import type` or inline `type` in mixed imports, and spell intentional runtime side effects as bare imports. |
| Promises | Await returned promises inside `try` when rejection belongs to its handler. Keep promise executors free of return values. Await thenables, handle Promise failures in callbacks that return `void`, and keep asynchronous assertions awaited. Use `Error` for throws and Promise rejections. Treat callback rejection causes as `unknown` until narrowed. Preserve caught values when rethrowing and document framework-specific exceptions. |
| Strings and fallbacks | Format arrays and objects explicitly for display. Reject conditions that TypeScript proves redundant across the repository. Keep guards for real runtime gaps in upstream types, such as redirected stdout without a terminal width. Literal loops such as `while (true)` are allowed. Use optional chaining for repeated nullish guards and `??` when absence is the reason for a fallback. Use strict equality. Use `Predicate.isNullish` or `Predicate.isNotNullish` to check for both `null` and `undefined` while preserving falsy values. A blank tool choice clears the selection, and a blank target name uses its display fallback. |
| Collections and layout | Pass a comparator to `sort` and `toSorted`, including for string arrays. Use `Order.String` for stable code unit ordering. Favor direct collection passes, avoid repeated accumulator copies, and use `Set.has` for membership-only lookups. Explain conditional spreads that deliberately omit a key. Give symbols descriptive names. Oxlint can fix readable spacing and Oxfmt preserves it. |

In app, package and catalog source under `src/**/internal/`, put `@internal` on its own JSDoc line above each local export or its declaration. A single `/** @internal */` also works. Re-exports of imported bindings keep the original documentation. The repository layout plugin adapts [effect-atproto’s internal export rule](https://github.com/lloydrichards/effect-atproto/blob/b1cc3bb2f143dcc7d140d175e370dbf83369b971/tools/oxlint/internal-exports.ts).

CLI and package source, Recipe Builder atoms, and workers reject nested Effect runtimes, native try/catch in Effect generators, leaking service requirements, and merging Layers with unsatisfied dependencies. App, package and catalog source and scripts, plus the author tests, reject misused spreads and check arguments, assignments, calls, member access and returns for inferred `any`.

Keep block nesting to three levels across the repository. App, package and catalog source and scripts, plus repository tools, allow up to four nested callbacks. Test suites and stories can nest callbacks more deeply.

Across the repository, use Effect matching or a lookup table for chains of literal comparisons against the same value.

Runtime `typeof` checks are limited to explicit type guards and probes for undefined bindings. Use Effect predicates for known unions and decode external data at its boundary. The rule covers all linted files except `packages/scaffold/test/fixtures/**`. CI compares both the included and excluded paths of existing overrides.

Use ES modules and immutable export bindings. Production source, scripts and tools reject runtime import cycles. Type-only imports can connect contracts without a runtime edge. Keep const enums out of modules compiled in isolation.

In Vitest suites, give cases distinct titles, register each lifecycle hook once per suite and use the workspace test runner. Avoid test aliases, direct mock imports and interpolated snapshots.

The integrity check compares core and TypeScript rules across bare and plugin-qualified names. Avoid competing aliases in one rules object.

CI compares existing test, build, docs, package and generated validation commands, including `check:registry` before publishing. It selects the root manifest and workspace manifests using the base revision’s inclusive and exclusive patterns, including nested workspaces. Keep all existing workspace globs and avoid adding exclusions.

The service key check follows top-level `const` aliases, object destructuring and the first call in `Context.Service<Self>()(key)`. Create each service with a fresh builder. Calling the same saved builder twice mutates the shared class key, even when the two literals differ. Review mutable aliases separately.

In a single test file or suite callback, give `@effect/vitest` tests distinct static titles. The companion rule covers `it.effect`, `it.live`, property tests and destructured layer callbacks. Anonymous layers register in the surrounding suite. Table-driven `.each` and dynamic names are outside its scope.

Use `Schema.is` for Effect schema classes. The guard can recognize values built by another copy of the same schema.

Use `Effect.mapBoth` when adjacent operations transform the success and failure values of the same Effect.

Use a generator when the body yields. A prompt that returns a constant or a pure action can return `Effect.succeed` directly.

Callbacks in loops must capture the intended iteration’s value. Snapshot reassigned bindings before scheduling work.

Use `toReversed()` to traverse arrays in reverse order without changing the original array.

Keep Node’s `createRequire` bridge out of ES modules. The repository checks named imports, destructuring and direct member access on imported Node module bindings.

## Effect and React scopes

Give Effect queues, PubSub hubs and callback streams finite capacities. Specify a finite `bufferSize` for callbacks and repeatable event listeners. Avoid infinite replay and explicitly unbounded stream or channel buffers.

Keep service acquisition failures typed. Avoid Layer.orDie and Effect.orDie during Context.Service construction and layer acquisition. Recovery inside a service operation is a separate decision.

Keep unwrapped Redacted values out of HTTP response bodies, Effect failures and tagged error payloads. This includes errors returned by the `catch` callbacks of `Effect.try` and `Effect.tryPromise` and schema-encoded data attached to a response. A credential may still be used to authenticate an outgoing request.

Keep unwrapped Redacted values out of Effect logs, log annotations, spans and span events. Log a status or a redacted value instead of the secret. JSON serialization with a missing or null replacer still exposes secrets. Passing `Redacted.value` directly to an error mapper also exposes them.

Yield services individually instead of capturing Effect.context() and providing it to a nested Effect or Stream or turning it into a Layer. Explicit context replacement with Effect.setContext stays available for distinct resource lifetimes.

Yield a service at its call site. A static method on Context.Service that only fetches itself and forwards its parameters to an instance method hides the dependency. This includes `useSync`. Keep explicit tracing options and deliberate result discards. For a bare final yield, the rule requires an inline signature returning a void Effect.

Keep test runners and imports from test suites out of src/ and app/. The check covers relative paths and the `@/` and `~/` source aliases. A service for an external system can expose a layerTest without importing its tests.

| Where | Convention |
| --- | --- |
| Type-checked Effect code | Preserve success, error, and requirements types when wrapping functions. Use tagged failures and carry the original cause. Provide independent Layers together and express dependencies with `Layer.provide` or `Layer.provideMerge`. Use direct success constructors, yield Effect-based schema operations in generators, and put one `Effect.orDie` around a generator with a shared defect policy. |
| Schemas and exported signatures | Derive type aliases from `typeof X.Type` or `typeof X.Encoded`. Use named types for local schemas in exported signatures across the repository, including exports from internal modules. Decode known encoded inputs with the typed decoder. Construct schema classes with their constructors, use `Schema.TaggedStruct` for tagged structs, and use `Schema.Finite` when a number must be finite. |
| Package and CLI source, Recipe Builder workers and atom state | Use Effect matching and allow explicit type guards. Rebuild class instances with their constructors and fields. |
| Scaffold source | Name traced Effect spans. Use `Effect.fnUntraced` where a span adds no value. Keep failures from inline Effect code in the typed channel and catch external exceptions at their boundary. Avoid bare nested generators. |
| App, package and catalog source, scripts, tools and docs stories | Construct decoded values with their schema or class. Use `Data.taggedEnum` for encoded catalog inputs that still carry unvalidated strings or template references. Test inputs, CLI stories and test fixtures can supply literal tagged data. |
| Recipe Builder and Catalog Explorer | Use schema guards or Effect matching for tagged domain values. A single ternary can choose between two UI labels. |
| Docs app and Storybook | Keep hooks in call order with accurate dependencies. Memoize context objects, define components at module scope, and derive display values during render. Use stable data keys and explicit native button types. Document the positional keys of read-only text fragments that can repeat. Hook checks stay scoped because Effect service methods such as `CatalogCache.use` can look like hooks. |
| Tests | Type `vi.fn` with the signature it replaces. Avoid Vitest and Jest module mocking, and explain specific exceptions such as CLI tests replacing command-owned services. Await `expect.poll` and give cases with different expected outcomes their own tests. |

Bound retries in repository and generated code. The shared rule checks known infinite schedules passed to Effect, Stream and HTTP client retries. Use a finite schedule or an attempt limit. A later Effect timeout can also bound an Effect retry. Review dynamic policies and error selection separately.

Keep HTTP requests outside SQL transactions. The shared check follows identifiable Effect SQL and HTTP clients through direct calls, pipelines and yielded Effects. A callback deferred with the same client’s `afterCommit` runs outside the write. Review indirect calls and other kinds of I/O separately.

Give every background fiber an owner. The shared rule rejects calls to `Effect.forkDetach` and uses as pipe steps or callback arguments. Use `forkChild` for request work, `forkScoped` for the current scope or `forkIn` with the scope of a longer-lived service.

The service-constructor import rule protects the configured implementation modules by path. Their owning Layer modules may import or re-export them. Callers use the service or Layer from its owner.

The author package’s source (including internal modules) and tests use the workshop’s Effect strict preset in Oxlint. The native Effect language server reads explicit severities for those same rules from the shared TypeScript configuration. Both allow unstable and experimental Effect APIs in this scope. The source and tests share the type-aware checks for unsafe values and Effect service requirements. Both also check traced functions, nested generators, and throws inside Effect generators. The editor and CI also check those files for global JSON operations, floating Effects in Vitest, unnecessary generators, and incorrect returns inside generators. The author override takes precedence over the general test exemptions. All author source modules follow the source complexity and exported schema-signature rules. Tests keep the public-import and module-mocking checks, including fixtures that contain TypeScript examples. Negative type cases use `@ts-expect-error` with an explanation. Raw template files remain fixture data.

In the author package and its CLI catalog-build acceptance suite, pass `Effect.fnUntraced(function* () { … })` directly to `it.effect` and other callback consumers. Put table-row parameters on the generator and pass whole-Effect transformations as further arguments to `fnUntraced`. Oxlint checks inline arrow callbacks in the editor and CI. The Effect language service checks named functions with `effectFnOpportunity`.

The docs workspace checks visual overrides at call sites for atoms, molecules, and organisms. Shared components own their theme-token colors and internal structure. Callers compose them with layout classes and named variants. The direct color check applies to Recipe Builder and its stories. Extend that scope as other feature areas move their visual treatments to shared components.

## Generated projects

The repository pass excludes raw catalog templates and authoring fixture templates. The repository and generated catalog extend the same anti-slop profile. Register a new rule in its plugin and select it in the shared profile. The repository config owns narrower scopes and implementation-module paths. The CLI E2E probe checks every registered rule for an error in the generated catalog profile.

The CLI E2E workflow also builds the default authoring workspace with `bun run catalog:reset-workspace`. Run `bun run lint:catalog` to check the existing render or pass `--root <directory>` for a separate reset. Use `--json` for locations and file contributors from `.catalog-build-manifest.json`. Contributors identify the file owners, not the exact lines a contribution produced. The `catalog/context-key` check requires literal, nonempty Effect service keys and checks for duplicates within each generated package. The nearest `package.json` defines the boundary, so independent apps can reuse a key such as `RpcClient`. This scan has no historical baseline. The scan includes files added by Finalize and excludes test and spec files. Missing sources and incomplete scans fail. Any finding fails the job. The workflow also runs `bun run catalog:validate-workspace` to check formatting, lint, and types in the generated project.

CLI E2E runs the anti-slop profile over the full generated tree, including root scripts and tooling, for the default Official project, an Official Nx recipe with a Worker client, Postgres, and telemetry, an Official Node recipe with SQLite, and the Deno catalog. It also checks the Labs receipt recipe and the Author registry starter. The workflow runs on pull requests that change catalog, scaffold, CLI, or lint inputs, including stacked pull requests. The extra pass excludes test and spec files so decoding tests can supply independent input. The Author starter uses literal tags for catalog declarations, so only that file is exempt from the tagged-construction rule. The generated-project linter checks its own disable directives. The catalog pass rejects unused anti-slop directives.

Run the spacing autofix on the materialized workspace before porting whitespace changes to the catalog. Use constructors for tagged runtime values. Define internal unions with `Data.TaggedEnum` or derive them from a Schema. Use exhaustive Effect matching for tagged dispatch and guards for single-variant checks. Generated chat code reads MCP resources through the app-owned service Layer. Chat sessions own fresh AI instances and expose a scoped operation for a single turn. Managed chat keeps the session history for replay. Each watcher subscribes before reading history and uses an offset to catch up from a single pending notification. Terminal chat and tick publishers wait for queue capacity. Receipt subscriptions combine refreshes only for the receipt storage key.

Generated projects run lint and workspace type checks with `bun run check`, `npm run check`, `pnpm run check`, or `deno task check`. Standalone Oxlint and Vite+ load the same configuration. Both block warnings and report unused disable directives as errors. The root `.oxlintrc.json` or `oxlint.config.ts` loads the shared rule groups from `tools/`. Keep exceptions scoped to the source files that need them and emit Effect Oxlint suppressions only when the generated project loads the Effect rules. The generated TypeScript 6 and 7 configurations make the enabled Effect diagnostic overrides errors. Adding a workspace preserves a custom root check script. The generated check also runs the Alchemy infrastructure type check when present. TypeScript 7 adds the patched Effect presets and type-aware rules. TypeScript 6 keeps the Effect language-service compiler patch. Deno uses its native linter when no lint tool is selected and permits the extensionless workspace imports that its runtime resolves.

Generated TypeScript 7 projects allow the unstable modules used by the selected catalog examples. A feature can depend on an internal workspace module that contributes its `package/module` paths to the base config. The scaffold [merges those entries](../domain/contributions.md#contribute-unstable-effect-apis) into the existing list. Use file-scoped config overrides for Node-only scripts and fixtures that need built-in imports. A Node server factory supplied directly to the Effect platform adapter can use an import-level exception.

Use `h.keyed` with a stable model ID for Foldkit rows representing records. Foldkit's `keyed-required-for-mapped-rows` checks mapped callbacks that use an item's `id`. For views and updates, use `no-impure-call-at-decision-time` to audit calls to time and randomness globals outside deferred callbacks. Use Effect's `Clock`, `Random`, or `SecureRandom` inside the command or lifecycle callback that needs it.
