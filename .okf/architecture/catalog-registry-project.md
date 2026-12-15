---
type: Decision
title: Catalog registry project
description: Accepted shape of the author catalog and the standalone catalog registry project it generates.
status: stable
sources:
  - id: issue
    resource: https://github.com/lloydrichards/stack-effect/issues/297
  - id: targets
    resource: ../../catalogs/author/src/targets.ts
  - id: modules
    resource: ../../catalogs/author/src/modules.ts
  - id: entry
    resource: ../../catalogs/author/templates/catalog/catalog/index.ts
  - id: starter
    resource: ../../catalogs/author/templates/catalog-starter/catalog/starter.ts
  - id: scripts
    resource: ../../catalogs/author/templates/catalog/scripts/platform.ts
  - id: e2e
    resource: ../../apps/cli/e2e/registry-project.test.ts
  - id: staging
    resource: ../../apps/docs/scripts/check-starter.ts
  - id: release
    resource: ../../.github/workflows/publish.yml
  - id: versioning
    resource: ../../.github/scripts/version-release.sh
  - id: preflight
    resource: ../../.github/workflows/check.yml
  - id: deployment
    resource: ../../.github/scripts/registry-release.sh
  - id: escape
    resource: https://github.com/lloydrichards/stack-effect/issues/304
generated: { by: codex, at: "2026-12-15T18:20:47+01:00" }
---

# Catalog registry project

Status: Implemented.

The docs site hosts `author.json` at `/registry/v1/author.json` beside the official catalog. `check:registry` and `verify:create-path` check the deployed create path.

## Keep the author catalog separate from the official catalog

`catalogs/author` defines the author catalog with the [catalog authoring package](catalog-authoring-package.md "is built with"), like `catalogs/official`. Its build writes `dist/registry/v1/author.json`. Adding its definitions to the official catalog would change the official document and offer an authoring target in every project.

The author catalog declares `requires: ["official"]` and defines no `workspace` target. The registry project uses the official workspace: its tooling, TypeScript config, and Finalize steps. Its files depend on that workspace, for example by extending `@repo/config-typescript/base.json`. Declaring the dependency makes a custom-only selection fail with the named `requires` error instead of creating a broken project. Consumers select it [with the official source](catalog-source-selection.md "selected via"): `--catalog official --catalog author=<url>`.

## Split tooling from the example

- The `catalog` target (default name `registry`, so `apps/catalog-registry`) contributes the tooling. This covers `package.json`, `tsconfig.json`, the README, `catalog/index.ts`, and the `build`, `validate`, and `preview` scripts. It supports Bun and Node. The end-to-end test covers Bun. Node with npm, pnpm, turbo, and nx was checked by hand.
- The required `catalog-starter` module contributes the example definitions and template files. Its `starter` program yields `Workspace`, `App` and `Greeting`. The entry imports the required program directly. Later modules can append programs to `Tuple.make(starter)` with `ts-call-arg`. Each program retains its own service requirements. [^starter]
- The generated catalog is standalone. It supplies its own `workspace` target, an `app` target, and one module with one plain template file. Its `catalogId` is the project name, and its build writes `dist/registry/v1/catalog.json`.

Re-adding the registry seeds missing starter files with `createOnly`. It preserves the existing manifest, README, catalog code, scripts and templates so an older entry keeps the scripts that understand its exports. [^targets] [^modules]

The default export in `catalog/index.ts` uses `Catalog.define` with declaration order and `BuildRoot.layer("..")`. The three scripts share a `buildEntry` call that resolves the entry relative to `scripts/platform.ts`. Running `stack-effect catalog build catalog/index.ts` from the registry package prints the same bytes as the build script writes. [^entry] [^scripts] [^e2e]

## Depend only on published packages

The registry project depends on `@stack-effect/author` and `stack-effect` with `~` ranges, because pre-1.0 minor versions may break. The `effect` pins equal the author package's `effect` peer. A test in `catalogs/author` enforces the Effect pins. Before deploying, release staging renders the Bun and Node starters from the candidate registry assets and verifies that their dependency ranges admit the release's CLI and author versions and that the Effect pin satisfies the author's peer. The release manifests are the version source for this check. A boundary test allows no other `@repo/` reference than the generated workspace's own `@repo/config-typescript`.

When Changesets prepares the version PR, its version script updates both starter ranges from the bumped manifests and regenerates the CLI reference. The required `Check` job for pull requests runs the preflight on the repository's `changeset-release/main` branch. It renders and checks the Bun and Node starters and fails if regenerating the CLI reference changes or adds a file. GitHub can hold the workflow for approval when Changesets creates or updates the PR with `GITHUB_TOKEN`. See sources `versioning` and `preflight`.

For a staging failure that needs a source fix, dispatch Release on the corrected `main` commit with its full SHA in `publish_commit`. Release verifies the selected commit and stages it before Changesets publishes the existing versions. A dispatch with an empty input rehearses staging and promotion against the registry assets already in production. See sources `release` and `deployment`.

## Preview through the CLI

The package exposes no preview API. `preview <target>/<name>:<module>` builds the catalog and serves it on a free `127.0.0.1` port as `application/json`, with no validators. It then runs `stack-effect create --dry-run --show-files` with only that source and an empty `XDG_CACHE_HOME`, and fails if the CLI reports cached data. The preview is custom-only, because a standalone catalog cannot compose with the official one. Both define `workspace`.

## Keep template files out of workspace tools

The build embeds each template file byte for byte. If a formatter or linter rewrote `templates/`, the published document would change without an edit. The target adds a nested config for each tool:

| Tool | Mechanism |
| --- | --- |
| oxfmt | `.oxfmtrc.jsonc` repeating the workspace options, because the nearest config replaces rather than merges |
| oxlint and `vp lint` | `.eslintignore` |
| biome | `biome.jsonc` with `root: false` and `extends: "//"` |
| dprint | `dprint.json` repeating the workspace config, because `extends` rejects the inherited `includes` |
| TypeScript | `include: ["catalog", "scripts"]` |

Tests keep the repeated oxfmt and dprint configs equal to the official ones. The end-to-end test checks that a format run between two builds leaves the document identical.

## Keep the consumer’s target identity

When Stack Effect creates the registry project it resolves tokens in the starter’s own source files. The starter calls `Catalog.targetPath` and uses `Catalog.packageName` to produce those tokens during the later catalog build. The resulting JSON keeps the tokens until a consumer chooses a target name. For example, previewing `app/web:app-greeting` writes `apps/web/src/greeting.ts` and sets the package name to `app-web`. [^starter]

## Alternatives not selected

- A standalone author catalog with its own workspace. It could not be selected with the official catalog, and authors would lose the official tooling.
- A preview export in `@stack-effect/author`. It would bundle `@repo/scaffold` into the public package and could drift from CLI behavior.
- Hardcoded paths instead of tokens in the starter. They teach the wrong pattern and break when a consumer names the target.
