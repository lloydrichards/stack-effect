# @stack-effect/docs

## 0.11.0

### Minor Changes

- 73c8a86: The [Author docs](https://stack-effect.lloydrichards.dev/author) bring together the catalog publishing walkthrough, guides to targets and modules, and the generated `@stack-effect/author` API reference. Existing guide links redirect to the corresponding articles.
- fdadd40: Open recipes from the homepage and guides in Recipe Builder to preview their generated files. Use the Explorer links to inspect the selected targets, modules, and their dependencies. The guides’ Markdown exports include the same links.
- 769f43a: The docs site now publishes [Storybook](https://stack-effect.lloydrichards.dev/storybook/). Browse the web components in isolation and share a direct link to an example or its component documentation.

## 0.10.2

### Patch Changes

- 437fb43: `bun run dev` now builds every connected MCP UI before starting the server. Adding an MCP UI upgrades the previous stock Vite+ `dev` command automatically.
- da7af16: Generated guides and indexes use plain Markdown headings and links. Adding modules preserves existing guide sections, including sections from other target kinds.
  
  When `stack-effect add` encounters an older guide or index with HTML comment markers, it shows the proposed diff. Skip the conflict to keep your edits, or override it to replace the file with the generated Markdown for the current selection. The command previews the final changes before writing.
- ec0dd6b: The generated React RPC demo now displays the final tick, and generated docs projects include the API reference script in type checks.
- 23f8a29: Enable telemetry per target with Browser Chat Telemetry or WebSocket Presence Telemetry in React and Foldkit apps, or Chat MCP Telemetry on servers and CLIs. Adding MCP capabilities later preserves the installed observer and chat prompt schema.
  
  The updated Official catalog requires Stack Effect CLI 0.29.0 or later. Upgrade before running catalog-dependent commands against it.

## 0.10.1

### Patch Changes

- c828245: The getting-started OTLP example cancels stalled HTTP attempts after 10 seconds so telemetry exports can recover.
- c6e8569: Publish the Official and Labs catalog telemetry updates and document how to enable the signals in an existing Hello server.
  
  Upgrade the previous stock workspace `.gitignore` to exclude local Effect source checkouts, and refresh the setup and catalog authoring guides.

## 0.10.0

### Minor Changes

- 8e214fd: `init` and `add` generate a `.env.example` with settings grouped by feature, placeholders for required secrets, and commented optional overrides. Later adds fill in missing keys while preserving your comments, values, and private `.env`.
  
  When a module needs environment settings, `add` updates recognized Node and Deno scripts to load `.env` and reports a conflict for customized scripts.
  
  Catalog authors can use `envExample(name, { group, value, comment })` to group settings. Grouped examples require a CLI with `contribution:env-example-group` support.
- 776230d: Run a local Grafana stack to inspect OTLP traces, metrics, and logs. Select **Local Grafana** in Recipe Builder or add it from your project root.
  
  ```sh
  stack-effect add --target workspace/root:workspace-telemetry-lgtm
  bun run telemetry:up
  ```
  
  Run `bun run telemetry:down` to stop Grafana and keep the stored data. The Compose file and its helper live under `tools/telemetry/`. Selecting traces, metrics, or logs adds export setup and signal-specific guidance to `.docs/development/telemetry.md`. Local Grafana, Effect DevTools, and Worker Tracing add their own sections there. Adding another telemetry module preserves your edits to the guide.
- f4e0ea0: The project guide at `.docs/README.md` links to the instructions for your installed modules. Official modules share guides for databases, MCP, and Alchemy. Labs modules share guides for GraphQL, cluster counters, receipt workflows, and webhooks. Adding a module preserves your edits and keeps existing app-local guides in place. The index uses plain Markdown links and lists project commands in a single table.
  
  Catalog authors can declare a `markdown-index` to link to guides by path. Catalogs that declare it need a CLI with `contribution:markdown-index` support.
- 8ef37fe: Official workspaces get a plain Markdown `AGENTS.md` with the workspace check command and links to the project guides and version-matched Effect guidance. Selecting Vitest adds `.docs/agents/testing.md` with the runtime-specific test command. If an existing `AGENTS.md` differs from the generated instructions, `stack-effect add` reports a conflict so you can keep your edits.
- e6f1ba9: Local Grafana, Effect DevTools, and Worker Tracing contribute to one guide at `.docs/development/telemetry.md`. Adding another module preserves your notes and edits. The server and CLI share one DevTools section. React DevTools adds the browser setup instructions.
  
  Catalog authors can use `markdown-section` to add a task to a shared guide. Catalogs that use this contribution require a CLI with `contribution:markdown-section` support.

### Patch Changes

- b1387f4: Recipe Builder groups telemetry signals below Test and uses matching checkbox rows for signals and repository tools.

## 0.9.2

### Patch Changes

- ceb4545: Catalog authors can require a known sibling call before editing a TypeScript entry point. The CLI and Recipe Builder report a conflict when the project has customized that call.

## 0.9.1

### Patch Changes

- 522f348: New catalog projects use Stack Effect CLI 0.27.x and the catalog authoring package 0.12.x.

## 0.9.0

### Minor Changes

- 6540986: Select traces, metrics, or logs with repeatable `--telemetry` flags on `init` and `create`, or use the checkboxes in Recipe Builder. All signals default to off. Shared recipe URLs and copied commands preserve the selection.
  
  ```sh
  stack-effect create orders --telemetry traces --telemetry logs --target server/api:server-http-api
  ```
  
  Catalog authors can use a named `when` condition on a whole contribution. Upgrade the CLI before switching to a registry with guarded contributions.

## 0.8.4

### Patch Changes

- f2940a8: Keep Explorer’s main selection route at one indentation level and indent side branches where they split.

## 0.8.3

### Patch Changes

- 1ef807f: Shorten catalog module titles in Explorer, Recipe Builder, and the CLI. MCP Cluster Counter Forms now show their renderer in the title.

## 0.8.2

### Patch Changes

- 4038ed7: The Explorer Selection panel shows how dependencies branch and wraps long labels and actions on narrow screens.

## 0.8.1

### Patch Changes

- 10c7a79: Recipe Builder and Catalog Explorer show registry details on demand. The add form fits in one row when space allows, and Explorer opens it in a bottom sheet on phones.

## 0.8.0

### Minor Changes

- a33bd74: Wrap long lines in the Recipe Builder file preview with line numbers aligned. Copy the selected file with its original line breaks.
- 970fba2: Search for a target by name in Recipe Builder. Review the target's name and generated folder before adding it to the recipe.
- 78ecdc8: Choose SQLite or PostgreSQL on a named database package in Recipe Builder. In a Todo recipe, rename the database target to `team/tasks` and the recipe keeps using it.

### Patch Changes

- 479868c: Recipe Builder target cards show the generated folder below the target name. Expand a card to find its module and provider options.
- ac62d61: On narrow screens, Recipe Builder gives nested modules more space and makes provider options easier to tap. Unavailable providers show the reason beside the option. An open select menu announces its field name. Module info icons sit beside their names, including in nested dependencies.
- 6e41d5d: Recipe Builder shows the selected file's full path next to the guided file tree.

## 0.7.4

### Patch Changes

- fdb6d6d: New Foldkit Cluster Counter projects keep history rows attached to their counter IDs as the list updates.
- 4c11ce8: Recipe Builder highlights the folder path to the selected file in the repository explorer.
- 27ee024: The documentation table of contents adapts to the available width and moves keyboard focus to the selected heading. Code examples have stronger contrast in light mode. Recipe Builder keeps both repository panes usable when resizing and makes catalog recovery actions easier to reach on small screens.
- e30e2c0: Recipe Builder lets you choose one stack preset or clear it with None. Click anywhere on a target row to open its module settings.

## 0.7.3

### Patch Changes

- 12fb1b0: Recipe Builder shows each target's module and provider choices from the loaded catalogs. Required choices appear with the modules that need them. Shared links with unnamed package targets, such as `target=package-library/`, now open while the catalog loads.
- 55ea3f5: Light mode now meets WCAG AA contrast for ANSI terminal output, destructive text, inactive tabs, and Recipe Builder's added and changed files. Screen readers announce the Builder command with its label. The code-block copy-error tooltip is readable, and the header menu slides in from the direction you move.

## 0.7.2

### Patch Changes

- 08b910b: Move Explorer node details to the top right on mobile and animate zoom while keeping the size legend in sync.
- 991b5f8: Explorer shows a loading message immediately on direct visits and refreshes.

## 0.7.1

### Patch Changes

- d8a683b: Keep the Explorer's Lines of Code legend in sync with graph zoom and viewport size.

## 0.7.0

### Minor Changes

- a915718: Catalogs define target directories, tooling defaults, database providers, and named target dependencies. Builder and the CLI use those definitions to generate projects.
  
  CAFE supports a separate Effect server for WebSocket Presence and AI Chat. Rename CAFE apps or resolve a Worker directory conflict in Builder. Alchemy follows the chosen names. AI, database, and Labs library targets have their own target kinds.
  
  Upgrade pinned CLI and authoring tools before using the updated official registry.
- 22e4b4a: Explore catalog targets and modules at `/explorer`, then return to the same recipe in Builder. Node sizes reflect contributed template lines. The graph stays visible while catalogs load and respects reduced motion.

### Patch Changes

- ddaad7f: Open documentation links directly without a page rendering error.

## 0.6.0

### Minor Changes

- bab3846: Labs adds an Effect Graph task planner that orders prerequisites and reports missing tasks, duplicate IDs, and cycles.
- 2bf64a0: Labs adds a typed GraphQL client to Bun, Node, and Deno API servers. Selecting the client also installs the query endpoint, so one server demonstrates the complete lookup. Set `UPSTREAM_GRAPHQL_URL` to use a different endpoint.
- 76e762c: Labs adds a signed Discord PING/PONG example for Bun, Node, and Deno servers with a credential-free fixture.
- b0ccea9: Explicit app target names now determine the folder under apps/. Use a blank target name to keep the catalog default folder.
  
  `--target server/api:server-http-api` now generates `apps/api`. To add modules to an existing `apps/server-api` app, use `--target server/:server-http-api`. If a later add reports a conflict with an existing named app, include that app's target in the same command.
  
  For a previously generated custom app, move it to the new folder and update any workspace paths, imports, or scripts that reference the old folder before running `add`. The workspace package name stays the same.
  
  In custom catalogs, a required child module must support every target its parent supports. Widen the child's support or make it optional if it applies only to some targets.
- a05752a: Labs adds a signed GitHub issue webhook for Bun, Node, and Deno servers. A fixture client demonstrates applying one allowlisted label without writing to GitHub.
- 666a253: Breaking: the browser worker, managed chat runtime, and Web Fetch toolkit now come from Labs. To keep using them in an existing project, retain `official` and add `{ "name": "labs", "url": "https://stack-effect.lloydrichards.dev/registry/v1/labs.json" }` to `stack.effect.json` under `catalogs`.
  
  New Recipe Builder sessions start with both sources. Labs also adds a Bun PersistedQueue example with separate enqueue and consume commands backed by SQLite.
- f653e73: Labs adds an Effect Cluster counter for Bun, Node, and Deno servers and an optional CLI command. Run `counter a` twice and `counter b` once to see that each ID keeps its own count.
- 9fea5ae: The official catalog adds a Documentation Site target for Bun projects.
  
  Use `bunx stack-effect@latest create my-project --target docs/ --yes` to generate a static MDX site in `apps/docs`.
  
  Optional modules add Mermaid diagrams, an API reference, header pages, and a browser worker demo.
- 9d58269: Labs adds a GraphQL query module for Bun, Node, and Deno servers. Query one item through an Effect lookup service, and swap in your own service when you are ready to use real data.
- 1bb387b: The Labs Receipt Workflow forms for React and Foldkit now support Postgres. Choose SQLite or Postgres in Recipe Builder, or pass the database provider explicitly when creating the project from the CLI.
- 8aea206: Labs adds a durable receipt workflow for Bun, Node, and Deno. Run it from the CLI to see execution resume after a restart, or use the React and Foldkit forms to submit a receipt and follow its status after a refresh.
- 377a1db: Labs can generate a shared Chat Bot package and connect it to Slack. Install the generated Slack app, mention the bot with `ping`, and edit `Bot.ts` to customize its reply.
- 3e6ce86: Graph Task Planner is available on Bun, Node, and Deno shared packages and exports `TaskPlan` from publishable libraries.

### Patch Changes

- fcd6a81: New catalog registry projects import `@stack-effect/author` through its `Define`, `Template`, and `Build` subpaths and depend on `~0.6.0`.
- 5326799: The Labs Graph Task Planner documents its public API and includes a package-root scratchpad that demonstrates how to call it.
- 776e985: New projects use Effect 4.1.6. Catalog authors should install Effect 4.1.6 with the matching @stack-effect/author release.
- 58812b0: Recipe Builder shows targets required by selected modules under Your targets.
- 7106833: Generated projects and Recipe Builder previews omit empty layer placeholders when modules contribute real layers.
- 9a8e10f: New Nx projects with TypeScript 7 install successfully with npm.
- 95f7f7e: Reapplying Workshop Checklist now asks before replacing custom instructions.
- 9b22295: Recipe Builder shows why a catalog or preview failed under its message, one `Caused by:` line per underlying error.
- 241913d: Module names are easier to scan in Recipe Builder and the CLI, with shorter labels and clearer names for dependencies.

## 0.5.0

### Minor Changes

- f02e39e: Configure a recipe in two steps. Explore module dependencies inline and see which generated files change as you edit the recipe.

## 0.4.0

### Minor Changes

- 31102fa: The documentation now provides llms.txt, Markdown for every content page, and a copyable coding-agent prompt. Use Copy Markdown or View Markdown to read the current page as text.

## 0.3.0

### Minor Changes

- 3501041: Recipe Builder now loads the current catalog from the registry and can compose named catalogs.
  
  For example, adding the author catalog renders:
  
  ```bash
  bunx stack-effect@latest create my-catalog \
    --catalog official \
    --catalog author=https://stack-effect.lloydrichards.dev/registry/v1/author.json \
    --target catalog/registry:catalog-starter
  ```
  
  Add a catalog by name and URL, or remove the official catalog when every selected catalog stands on its own; tool, database, and Git options hide until it is added back. A catalog that requires the official one keeps it selected. Shared links carry the selection in repeatable `catalog` parameters and ask before loading a custom catalog. During a registry outage, the Builder uses its cached catalog and shows a notice.
- 86c2242: Host the catalog registry and add guides for catalog updates, offline use, and publishing your own catalog.
  
  ```bash
  curl -s https://stack-effect.lloydrichards.dev/registry/v1/author.json | head -c 200
  ```
  
  The official catalog is served at `/registry/v1/catalog.json`, the author catalog at `/registry/v1/author.json`, and the `stack.effect.json` schema at `/schemas/v1/stack.effect.schema.json`, with CORS and revalidation headers for browsers.

## 0.2.2

### Patch Changes

- 1cb5192: Add an optional Husky and lint-staged developer-experience module.

## 0.2.1

### Patch Changes

- 437ed2b: Preserve the selected Bun runtime when restoring Recipe Builder state.

## 0.2.0

### Minor Changes

- 935f120: New projects now default to Bun, TypeScript 7, Vite+, Oxlint, Oxfmt, and Vitest.

  Generated commands omit these choices when they match the defaults. To keep the previous TypeScript 6, Turbo, and Biome stack, pass the corresponding `create` or `init` options explicitly.

  The Recipe Builder uses the same defaults and keeps existing Nx shared links compatible by selecting TypeScript 6, which Nx currently requires.

- 10eec6c: The Recipe Builder can now keep valid selections in the URL and copy a shareable recipe link.

### Patch Changes

- 04e55bb: The Recipe Builder now requires a database provider before enabling SQL-backed modules and identifies which selected modules prevent removing it.
- 898cc16: remove flash when changing the target name through optimistic loading web worker

## 0.1.1

### Patch Changes

- 0111a72: align child modules with correct nesting in target config

## 0.1.0

### Minor Changes

- c37d8de: add landing page with interactive workbench
- ba3a35b: add generated reference docs for cli commands
- 1126a39: add an interactive recipe builder with live scaffold previews
- 6c4d516: Add the initial Stack Effect documentation site.

### Patch Changes

- d431650: use shiki for syntax highlighter of respository explorer
- edf00da: add event analitics to recipe builder
