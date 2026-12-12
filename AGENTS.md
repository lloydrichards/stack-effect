# Stack Effect

Read the `AGENTS.md` in each workspace you change, if it has one. For scaffold or catalog behavior, consult the relevant [OKF contract](.okf/index.md) and update it if the contract changes.

For Official or Labs catalog modules and templates, edit and validate the [generated workspace](.agents/skills/catalog-workspace/SKILL.md) first. Then port the resulting diff back to the catalog.

## Work with Effect in this repo

For Effect API questions or changes, start with the relevant section of `.reference/effect/LLMS.md`. Use the read-only checkout at the `effect@<version>` tag matching the root dependency pin. If the checkout is unavailable, use `node_modules/effect/AGENTS.md` for the installed version. See [Effect checkout setup](CONTRIBUTING.md#local-effect-source).

For TypeScript conventions, consult the relevant section of the [coding taste guide](.agents/TASTE.md).

## Verify changes

Run `bun run check` from the repository root. For behavior changes, also run `bun run test --filter=<workspace>` for each affected workspace with a test task. Use the package name from its manifest. After editing `.okf/`, run `bun run okf:check`.
