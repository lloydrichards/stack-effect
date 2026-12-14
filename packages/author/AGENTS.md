# Authoring Package AGENTS.md

## Purpose

Catalog authors register targets and modules in a `Catalog.define` entry.
`Catalog.include` accepts existing definition groups during migration. Both
forms build a deterministic v1 catalog document with located validation
errors and provenance.

## Boundaries

- Depends on `@repo/domain` (contracts) and `@repo/catalog` (composition and
  v1 capability checks). Never import official catalog definitions or apps.
- Portable across Bun, Node and Deno: `src/` must not use `node:*`, `bun`,
  `Bun`, `Deno` or `process`; read files through Effect `FileSystem` and
  `Path`, which callers provide with their platform layer. Oxlint enforces
  this. This package owns the public modules and bundles the private
  catalog and domain dependencies for npm. Add each public module to
  `exports` and the compatibility root entry. tsdown derives the npm entries
  from these source paths and stages the installable package in `dist/`. Put
  its matching suite in `test/<PublicModule>.test.ts`.
- Every definition source and template must be a file URL or absolute path
  inside the build `root`, so reported paths and provenance are the same on
  every machine.
- Keep source selection and script trust in the CLI and loaders.
  `finalizeScripts: "allow"` lets the build emit scripts. The
  [CLI scaffold pipeline](../../apps/cli/src/service/ScaffoldPipeline.ts)
  decides whether to run them.
- `requires: ["official"]` composes the caller-supplied `official` document
  for validation only. Official definitions never appear in the output, and
  no network access happens inside `buildCatalog`; `loadOfficialCatalog`
  fetches with the caller's `HttpClient`.
- Provenance is returned beside the document and never written into it.

## Fixture

`test/fixtures/standalone` is the external-author proof. It may import only
the `@stack-effect/author` subpaths, `effect` and `@effect/platform-*`, which
`test/internal/fixtureBoundary.test.ts` checks. Its templates and golden JSON are
excluded from formatting and line-ending conversion because their bytes are
embedded verbatim; regenerate the golden file only for intended output changes.

When changing the public API or packaging, run `bun run --cwd packages/author verify:package` from the repo root to check a clean install.
