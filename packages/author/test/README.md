# Catalog authoring tests

[Greeting](fixtures/greeting/registry.ts) is the catalog from the [publish your own catalog tutorial](../../../apps/docs/app/content/author/publish.mdx). Its [module](fixtures/greeting/src/greeting.ts) copies a script, generates run instructions, and adds a Bun-only file and package script. The [CLI acceptance tests](../../../apps/cli/e2e/catalog-build.test.ts) build the entry and preview the generated project on Bun, Node, and Deno.

| Example | What the tests check |
| --- | --- |
| [Vite](fixtures/vite/src/registry.ts) | Node and Bun produce identical JSON and trace the copied preset to `presets/vite.json`. |
| [Migration](fixtures/greeting/migration.ts) | A legacy module keeps its template source and can require Greeting by ID. |
| [Named roles](fixtures/greeting/roles.ts) | Rebinding a reader changes its package dependency and moves its generated file to the selected server. |
| [Workspace tools](fixtures/greeting/tools.ts) | A Bun project gets the catalog default unless the user selects another tool or clears the setting. |
| [Publisher layer](fixtures/roots/src/registry.ts) | Two concurrent builds of a cached entry open different templates. Each generated file and copy uses its own entry's root. |

## Run the checks

From the repository root, run the checks for the boundary you changed.

```sh
bun run --cwd packages/author type-check
bun run test --filter=@stack-effect/author
bun run --cwd packages/author verify:package
bun run --cwd apps/cli test:e2e e2e/catalog-build.test.ts
```

The type check covers [service requirements and invalid API calls](Contract.types.ts). The package suite exercises [registration and dependencies](Define.test.ts), [rendering](Template.test.ts), [builds and entry loading](Build.test.ts), and [Official linking](Official.test.ts).

Package verification installs the tarball in a clean project and builds the [standalone v1 catalog](fixtures/standalone/catalog.ts). It also emits a [publisher's declaration](fixtures/declarations/feature.ts) and type-checks a [consumer](fixtures/declarations/consumer.ts) against that declaration.
