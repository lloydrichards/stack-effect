# Contributing to stack-effect

Thanks for your interest in contributing to stack-effect.

## Development Setup

### Nix + direnv (recommended)

If you have [Nix](https://nixos.org/) and [direnv](https://direnv.net/) installed, the dev environment activates automatically:

```bash
git clone <repo-url>
cd stack-effect
direnv allow
bun install
```

The flake provides bun, node, and corepack.

### Devcontainer

Open the repo in VS Code or any editor that supports [Dev Containers](https://containers.dev/). The container includes bun, node, Oxlint, Oxfmt, and Playwright. Dependencies install automatically on creation.

### Manual

Install [Bun](https://bun.sh/) 1.2+ and run:

```bash
bun install
```

### Local Effect source

Git ignores the read-only checkout in `.reference/effect/`. Import Effect from the workspace's dependencies. To see the checkout's release, run `git -C .reference/effect describe --tags --exact-match --match 'effect@*' HEAD`.

If the checkout is missing or differs from the root Effect pin, run the following from the repository root. When evaluating an upgrade, set `version` to the target release on the first line.

```sh
version=$(bun -p "require('./package.json').devDependencies.effect")
upstream=https://github.com/Effect-TS/effect.git
if [ -d .reference/effect/.git ]; then
  git -C .reference/effect fetch --depth 1 "$upstream" tag "effect@$version" &&
    git -C .reference/effect switch --detach "effect@$version"
else
  git clone --depth 1 --branch "effect@$version" "$upstream" .reference/effect
fi
```

Inside the checkout, `LLMS.md` links to examples in `ai-docs/src/`. Each package under `packages/` owns its source and tests.

## Running the Project

| Command                           | Purpose                                 |
| --------------------------------- | --------------------------------------- |
| `bun dev`                         | Run all workspaces in watch mode        |
| `bun dev --filter=stack-effect`   | Run the CLI in watch mode               |
| `bun run build`                   | Build all workspaces                    |
| `bun run test`                    | Run all tests (Turbo + Vitest)          |
| `bun run test --filter=<package>` | Run tests for a specific workspace      |
| `bun run check`                   | Check formatting, lint, and types       |
| `bun lint`                        | Lint with Oxlint                        |
| `bun format`                      | Format with Oxfmt                       |
| `bun run type-check`              | TypeScript checks across all workspaces |

In a trusted Codex checkout, open `/hooks` to review and trust the project’s post-edit lint command. Use `apply_patch` for Codex edits so the hook runs Oxlint on edited JavaScript and TypeScript files. For shell edits, run Oxlint on the affected files directly.

For dead-code or complexity investigations, run `bunx fallow dead-code -f json` or `bunx fallow health -f json` with the repository's [Fallow config](.fallowrc.json).

Run `bun run check` before submitting a PR. Run the tests for each affected workspace separately.

## Architecture Overview

The CLI orchestrates a pipeline that turns user choices into a scaffolded project:

```
Selection ──> Blueprint ──> Plan ──> Apply ──> ApplyResult
                                                    │
                                               FinalizeReport
```

Each phase is a distinct domain concept with its own schema and service.

### Package Roles

| Package                      | Role                                                         |
| ---------------------------- | ------------------------------------------------------------ |
| `apps/cli`                   | CLI commands, prompts, and pipeline orchestration            |
| `packages/domain`            | Effect Schema contracts for every pipeline phase             |
| `packages/catalog`           | Read-only target and module definitions                      |
| `packages/scaffold`          | Blueprint resolution, planning, apply, and finalize services |
| `packages/config-typescript` | Shared TypeScript configuration                              |

## Common Contributions

### Adding a Module to the Catalog

For Official or Labs modules, start in the [generated catalog workspace](.agents/skills/catalog-workspace/SKILL.md). For generated UI, reuse the client's theme tokens and UI atoms. Follow nearby components for validation feedback, focus states, and accessible markup.

After validating the generated change, port it back to the owning catalog. For an Official module, use these files.

1. **Templates** — put each generated file body in `catalogs/official/templates/<module-id>/<path>` (store names that Git, Oxfmt, or Oxlint read, such as `.gitignore`, as `_gitignore`)
2. **Module definition** — declare the module with `Catalog.module(id, options)` in the relevant file under `catalogs/official/src/modules/`. Use `Catalog.copy("templates/<module-id>/<path>", Catalog.targetPath("<path>"))` for files owned by the target.
3. **Registry** — yield the module in its feature's `Effect.gen`. Register any new feature in `catalogs/official/src/moduleRegistry.ts`. The order of the yields determines the order in the published JSON.

See [Add a catalog module](.okf/guides/add-new-module.md) for a complete example. Each module specifies its ID and options.

- `title` and `description`
- `on` — the target kinds or named targets that can use this module
- `dependencies` — other modules that must be present
- `implies` — modules auto-added to other targets when this one is selected
- `contributions` — files and package.json entries this module produces

Use `markdown-section` when several modules contribute to one project guide. Use `pkg-json-entry` for a package's public `exports` subpaths. See the [contribution contract](.okf/domain/contributions.md) for the supported contribution types.

```bash
bun run test --filter=@repo/catalog-official --filter=@repo/catalog-official-integration
bun run type-check
```

### Adding a CLI Command

Commands use `Command.make()` from `effect/cli`:

1. Create the command in `apps/cli/src/commands/<name>.ts`
2. Register it in `apps/cli/src/command.ts` via `Command.withSubcommands()`
3. Add UI components in `apps/cli/src/components/` if needed

Commands access scaffold services (`BlueprintResolver`, `Planner`, etc.) through Effect's context. See existing commands for the pattern.

```bash
bun run test --filter=stack-effect
bun run type-check
```

### Fixing Bugs in Scaffold Logic

Each public module in `packages/scaffold/src/` is one lifecycle concept: `Blueprint.ts`, `Plan.ts`, `Apply.ts`, `Finalize.ts`, `Recipe.ts`, and `Catalog.ts`. Import it through its package subpath, such as `@repo/scaffold/Plan` for `Planner`. Deep implementations live in `src/internal/`, which the package does not export. The [package design skill](.agents/skills/stack-effect-design/SKILL.md#lay-out-a-package) describes the layout rules.

Tests live in `packages/scaffold/test/`, one file per public module (e.g., `test/Blueprint.test.ts`), and use `@effect/vitest`. The [testing skill](.agents/skills/stack-effect-testing/SKILL.md) covers placement and naming:

```typescript
import { describe, layer } from "@effect/vitest";

describe("MyService", () => {
  layer(MyService.layer)("method", (it) => {
    it.effect("should do something", () =>
      Effect.gen(function* () {
        const service = yield* MyService;
        // assertions
      }),
    );
  });
});
```

```bash
bun run test --filter=@repo/scaffold
bun run type-check
```

## Releasing

Releases use [changesets](https://github.com/changesets/changesets). Add a changeset with `bunx changeset`. When changesets are pending on `main`, the Release workflow opens a "chore: version packages" PR. Merging that PR publishes the bumped packages to npm.

Changes that affect the published registry assets (`/registry/v1/*.json` and `/schemas/v1/*`) also follow the deployment and qualification checklist in [apps/docs/REGISTRY-DEPLOYMENT.md](./apps/docs/REGISTRY-DEPLOYMENT.md): run `check:registry` against a public preview and production, then prove the create path with a newly installed CLI.

The workflow has no npm token. npm authenticates it through [trusted publishing](https://docs.npmjs.com/trusted-publishers) (OIDC). Each package's `repository` field must name this repository and its `directory`.

### Publish a new package for the first time

npm can configure a trusted publisher only for a package that already exists. So a new public package, such as `@stack-effect/author`, needs one manual publish:

1. Create the npm scope's organization, if it does not exist yet.
2. Check out the merged `main`, then build and verify the package:

   ```bash
   bun install
   bun run build --filter=@stack-effect/author
   bun run --cwd packages/author verify:package
   ```

3. Publish the current `0.0.0` version as a bootstrap release:

   ```bash
   npm login
   cd packages/author && npm publish ./dist --access public
   ```

4. Configure the trusted publisher. Your npm account must have two-factor authentication enabled; the command asks for it:

   ```bash
   npm trust github @stack-effect/author --file publish.yml --repo lloydrichards/stack-effect --allow-publish
   ```

   `--allow-publish` is required: new publishers allow only `npm stage publish` by default, and Changesets publishes directly. Leave the environment unset. Check the result with `npm trust list @stack-effect/author`.
5. Optional: under **Publishing access**, require two-factor authentication and disallow tokens.
6. Merge the version packages PR. CI publishes the first real version with provenance. For `@stack-effect/author`, CI then installs the published version in a clean project.

## References

- [AGENTS.md](./AGENTS.md) — repository instructions and verification commands
- [.okf/domain/ubiquitous-language.md](./.okf/domain/ubiquitous-language.md) — canonical domain terminology
- [.okf/domain/index.md](./.okf/domain/index.md) — precise definitions and invariants
