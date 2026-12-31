# stack-effect

## 0.30.1

### Patch Changes

- 8a198c1: Generated terminal chat and tick streams now wait for slow readers when their queues fill. Managed chat watchers catch up from session history, and receipt screens combine pending storage notifications into one refresh.
- 0009537: `catalog workspace reset` now selects one MCP renderer and its matching counter form by default. Generated Effect UI, cluster counter, and receipt projects pass the workspace lint checks.
- 13b19cc: Generated projects and catalog authors now use Effect 4.2.2. Upgrade your Effect packages and `@effect/platform-node-shared` override together. If Bun keeps a second copy of Effect under Foldkit, regenerate the lockfile with a clean install.
- 2596d55: Generated Labs projects now use schema guards and Effect helpers for tagged values. The default catalog workspace passes the shared lint rules.
- 393bb66: Generated WebSocket presence subscriptions limit each client’s backlog to 1,000 events. Slow subscribers recover the current roster and statuses if either the shared hub or the client queue overflows. Already recovered updates are skipped, and immediate disconnects release the client.
- 873dd69: Generated SQLite and Postgres apps now report database setup and migration failures through the layer’s typed error channel. Callers can inspect and handle startup errors.

## 0.30.0

### Minor Changes

- e719846: Build a TypeScript catalog entry on Node or Bun with `stack-effect catalog build`. The command validates the entry and writes v1 catalog JSON to stdout, ready to host as a catalog source. Effect logs and build errors go to stderr.
  
  ```sh
  stack-effect catalog build registry.ts > catalog.json
  ```
  
  See the [catalog publishing walkthrough](https://stack-effect.lloydrichards.dev/author/publish) for a complete example.

### Patch Changes

- 73a46b1: CLI help now lists the required inputs for `create`, shows how to pass a saved selection to `plan`, and warns that `catalog workspace reset` deletes local edits.
- 151c17a: Interactive setup now offers the workspace tools from the catalogs you selected. When you leave a tool unspecified, Stack Effect uses the catalog’s default for your runtime, if one is defined.

## 0.29.0

### Minor Changes

- da7af16: Generated guides and indexes use plain Markdown headings and links. Adding modules preserves existing guide sections, including sections from other target kinds.
  
  When `stack-effect add` encounters an older guide or index with HTML comment markers, it shows the proposed diff. Skip the conflict to keep your edits, or override it to replace the file with the generated Markdown for the current selection. The command previews the final changes before writing.
- 23f8a29: Enable telemetry per target with Browser Chat Telemetry or WebSocket Presence Telemetry in React and Foldkit apps, or Chat MCP Telemetry on servers and CLIs. Adding MCP capabilities later preserves the installed observer and chat prompt schema.
  
  The updated Official catalog requires Stack Effect CLI 0.29.0 or later. Upgrade before running catalog-dependent commands against it.

### Patch Changes

- 437fb43: `bun run dev` now builds every connected MCP UI before starting the server. Adding an MCP UI upgrades the previous stock Vite+ `dev` command automatically.
- ec0dd6b: The generated React RPC demo now displays the final tick, and generated docs projects include the API reference script in type checks.

## 0.28.0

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

- 20faf35: Run the generated root `check` command to lint and type-check the workspace. New projects report enabled Effect diagnostics as errors. Oxlint and Vite+ share the same commented rule groups, and Deno uses its native tasks. If your TypeScript 7 project pins `@effect/tsgo@0.68.1`, update it to `0.74.1` before adding targets from this catalog.

## 0.27.1

### Patch Changes

- ceb4545: Catalog authors can require a known sibling call before editing a TypeScript entry point. The CLI and Recipe Builder report a conflict when the project has customized that call.

## 0.27.0

### Minor Changes

- 6540986: Select traces, metrics, or logs with repeatable `--telemetry` flags on `init` and `create`, or use the checkboxes in Recipe Builder. All signals default to off. Shared recipe URLs and copied commands preserve the selection.
  
  ```sh
  stack-effect create orders --telemetry traces --telemetry logs --target server/api:server-http-api
  ```
  
  Catalog authors can use a named `when` condition on a whole contribution. Upgrade the CLI before switching to a registry with guarded contributions.

## 0.26.1

### Patch Changes

- 1ef807f: Shorten catalog module titles in Explorer, Recipe Builder, and the CLI. MCP Cluster Counter Forms now show their renderer in the title.

## 0.26.0

### Minor Changes

- 45ce524: Catalog modules can use `tsconfig-effect-unstable-apis` to add the Effect APIs they use to `allowedUnstableApis` in generated TypeScript 7 projects. Stack Effect keeps existing entries and removes duplicates.
  
  The updated hosted catalogs require Stack Effect 0.26.0. To publish a catalog that uses this contribution, build it with `@stack-effect/author` 0.11.0 and use it with Stack Effect 0.26.0 or later.
  
  New catalog registry starters use these package versions by default.
- e345ba4: Labs can scaffold an Effect UI client with Tailwind CSS v4. Vite prerenders the page for static hosting and the browser hydrates it. Add HTTP API Client to call a compatible Hello endpoint. [#548](https://github.com/lloydrichards/stack-effect/issues/548)
  
  ```sh
  stack-effect create effect-ui-demo --catalog official --catalog labs \
    --target client-effect-ui/web:client-effect-ui-http-api \
    --target server/api:server-http-api
  ```
- cb51de5: Set `HELLO_RATE_LIMIT=60` to cap `GET /hello` at 60 requests per minute per server process or Cloudflare Worker isolate. The limit is off by default. [#418](https://github.com/lloydrichards/stack-effect/issues/418)
- cb51de5: The Labs receipt workflow retries temporary database write failures. If the server restarts during a retry delay, the workflow resumes from the same database. [#418](https://github.com/lloydrichards/stack-effect/issues/418)

### Patch Changes

- 4ab587b: Next Steps and Skipped Scripts wrap to fit narrow terminals and keep the panel border visible.
- 26265c6: Generated React Todo clients cache the list and refresh it after you add, update, or delete an item. [#418](https://github.com/lloydrichards/stack-effect/issues/418)
- cb51de5: Labs Web Fetch retries transient failures at most twice and returns the failure when `Retry-After` exceeds five seconds. [#418](https://github.com/lloydrichards/stack-effect/issues/418)
- 29878c3: Generated projects scope Node-only Oxlint exceptions to tooling files.
- 5d5094c: CLI prompts keep file paths readable in narrow terminals, show selection labels in light and dark themes, and report the option you chose.

## 0.25.0

### Minor Changes

- 460d9ee: Add Workshop Tools to a generated MCP server to share a schedule in the attendee's time zone and serve a Markdown handout while the file is present. From the server directory, run the generated client with a time zone such as `bun run workshop:schedule Europe/Zurich`.
  
  Set `MCP_MAX_SESSIONS` on a generated MCP server to cap the number of stateful HTTP sessions. [#551](https://github.com/lloydrichards/stack-effect/issues/551)

### Patch Changes

- 2058c42: New projects use Effect `4.2.0`. If `stack-effect add` reports an incompatible Effect pin, update your Effect packages and the `@effect/platform-node-shared` override together before retrying. When adding Foldkit with npm, apply any scoped overrides listed in the error. [#547](https://github.com/lloydrichards/stack-effect/issues/547)

## 0.24.0

### Minor Changes

- db6a149: Use `--catalog official --catalog labs` to select Labs by name. Saved configurations still record the registry URL. Recipe Builder and `plan` use the shorthand in generated commands when the URL matches production Labs.
- 60364d9: Catalog modules can repeat a contribution for every target connected through a named role. Set `cardinality: "many"` on a `required-target` dependency with `fromModule`, then set `forEach` on the contribution. Within each repetition, `connectionIdentifier` and `dependencyPackage` resolve to the current connection.
  
  Catalogs using these fields require a CLI that supports `dependency:connected-target:many` and `contribution:for-each`. See [Repeat a contribution for each connected target](https://stack-effect.lloydrichards.dev/publish-catalog-registry#repeat-a-contribution-for-each-connected-target).
- 9d73677: With any custom catalog loaded, including Labs, `--yes` skips all Finalize commands. This includes official install, lint, format, and Git setup because they can run scripts from the generated project. Interactive runs start with every command unselected.
  
  Review the generated files and run the commands you need. To run all Finalize commands in trusted automation, pass `--trust`. See [Finalize consent](https://stack-effect.lloydrichards.dev/how-it-works#finalize-runs-setup-commands-separately).
- 785f0e2: Generate OpenAPI for an Effect HTTP API at `/openapi.json` and an offline-capable Scalar reference at `/docs`.
  
  ```sh
  stack-effect add --target server/api:server-http-api-openapi,server-http-api-docs
  ```
  
  Both document the groups in `src/api/DocumentedApi.ts`. If your server already had Todo before upgrading, add `TodoGroup` to that file. See [Document your HTTP API](https://stack-effect.lloydrichards.dev/getting-started#document-your-http-api).
- 143cd33: Scaffold MCP Apps from Labs with React, Lit, or Foldkit. The hosted Labs catalog now requires Stack Effect 0.24.0 or later. Several UI targets can share one MCP server, with a separate `ui://stack-effect/<package>` page for each. Add Cluster Counter Form to give the `increment_counter` tool an interactive view. Each server can host one Counter view.
  
  ```sh
  stack-effect create counter-app --catalog official --catalog labs \
    --target mcp-ui/dashboard:mcp-ui-lit,mcp-ui-lit-counter \
    --target mcp-ui/reports:mcp-ui-foldkit
  ```
  
  Older CLI recipes must move a server-side `view` binding to the UI's `server` role. Recipe Builder updates older share links when you open them. See [MCP UI setup and migration](https://stack-effect.lloydrichards.dev/catalog-registry#scaffold-an-mcp-ui) for the generated server changes.
- b2e1e8e: Add D1 or Effect tracing to an Alchemy Cloudflare Worker. D1 applies migrations on `infra:dev` and `infra:deploy`, gives each Worker its own database, and adds a sample `/db/health` route. Tracing sends Effect spans to Cloudflare Workers Observability.
  
  ```sh
  stack-effect add --target cloudflare-worker/api:alchemy-worker-d1,alchemy-worker-tracing
  ```
  
  Existing Workers need composition anchors in `alchemy.ts`. See [Add D1 or tracing to a Worker](https://stack-effect.lloydrichards.dev/alchemy#add-d1-or-tracing-to-a-worker) for the upgrade and sampling settings.

### Patch Changes

- e32ee1f: Catalog caching now carries forward validators from `304` responses. A rotated strong ETag triggers one full fetch so later runs can revalidate against the new ETag.
- c3175a0: `init` and `create` save `stack.effect.json` after Apply succeeds. Apply preserves executable permissions on replacements and reports a write failure if another process creates a file at a planned path before publication.
- c252e06: Conflict prompts in `init`, `create`, and `add` show what overriding would write. Prompts, Plan trees, dependency errors, and `plan --format llm` identify the targets or modules that contributed to each conflict, including automatically resolved dependencies.
- f817bfe: Generated projects use Effect 4.1.7. The catalog starter selects compatible authoring and CLI releases. If `add` reports an Effect version conflict in an existing project, update its Effect dependencies and the `@effect/platform-node-shared` override before retrying.
- 88d0b99: Interrupted prompts exit with code 130. `add --yes` requires `--target`, and `init --yes` on an initialized project exits with an error. Run `init` interactively to re-initialize. Pressing Esc at a text prompt validates the default before submitting it.
- 2d1c4cb: Finalize validates each script's working directory relative to the project and shows it in the prompt and audit output when it differs from the project root. On Windows, it rejects substituted names or paths that require shell quoting. Rename those values or use WSL.
- 5e8877a: Plan marks an existing file unchanged when its composed entries are already present or when its only difference is a leading byte order mark. A package manifest with a byte order mark can receive compiled exports or be skipped during Apply. Plan also rejects a file path that would need to be a directory for another planned file.
- 2620521: `plan` now keeps `selection.bindings` from stdin, so it plans the same Blueprint as `create --bind-target`, reports unused bindings, and includes `--bind-target` in its create command.
- 2a5ee06: `init`, `create`, and Recipe Builder validate project names before planning. Use `.` for the current directory or one safe directory name, such as `my-app`. Project and target names that start with `-` are rejected, and Finalize quotes substituted project names.
- 5fb3a51: `create`, `add`, and `plan` resolve one capability provider per target that all requesting modules can reference. Interactive choices follow the same rule. If a required module brings in a provider that another requester cannot use, the error identifies that provider and the affected requesters.
- 5bac46d: Catalog modules can contribute Vite plugins to React and Foldkit clients. Plan reports missing TypeScript call and object anchors before Apply. To add a plugin module to an older client, move your existing plugins into the named list in [the Vite upgrade instructions](https://stack-effect.lloydrichards.dev/publish-catalog-registry#contribute-a-vite-plugin).
- c28ded6: `catalog workspace reset` requires a build manifest before clearing a non-empty directory and exits with an error if any generated file fails to write.

## 0.23.0

### Minor Changes

- a915718: Catalogs define target directories, tooling defaults, database providers, and named target dependencies. Builder and the CLI use those definitions to generate projects.
  
  CAFE supports a separate Effect server for WebSocket Presence and AI Chat. Rename CAFE apps or resolve a Worker directory conflict in Builder. Alchemy follows the chosen names. AI, database, and Labs library targets have their own target kinds.
  
  Upgrade pinned CLI and authoring tools before using the updated official registry.

### Patch Changes

- bfb7557: Dry runs use the repository state captured during planning, and `add --dry-run` retries once if that state changes. Apply protects competing files and reports partial writes and cleanup failures. A write failure skips Finalize. Planning surfaces Finalize preparation errors, and scaffold output shows the next steps that apply.

## 0.22.0

### Minor Changes

- d612f41: `add` finds installed targets by their `package.json` name, so you can move a generated workspace and keep adding modules to it. Keep the manifest name and update workspace membership paths when moving a package.
  
  New targets with non-default names follow their explicit paths. For example, `client-react/battle-app/frontend` creates `apps/battle-app/frontend`, and an unnamed React or Foldkit client still defaults to `apps/client`.
- d612f41: Catalog module and capability dependencies can use `target: "self"` for the requesting target. An explicit identity always selects the named target, even when it has the same kind as the requester.
  
  Migrate custom catalog dependencies that relied on same-kind rebinding to `target: "self"`. Update the CLI before using the new v1 catalog. Consumers of `stack-effect schema` should read the new `target` field in place of `targetKind` and `targetName`.
- d18085e: Catalog templates now use directives such as `{{stack:projectName}}` and `{{stack:#if runtime=bun}}`. Other double braces pass through, so templates can include GitHub Actions or Helm expressions.
  
  Upgrade the CLI and authoring tools together. In custom catalogs, add `stack:` after the opening braces of each Stack Effect token and conditional delimiter, then rebuild and republish the catalog. The public registry URL stays the same.

## 0.21.0

### Minor Changes

- 7b70dfb: `init`, `add`, and `create` now add the provider a selected module needs when only one compatible module provides it, such as a cache module's backing store. When several modules could provide it, the command lists them and asks you to select one with `--target`; when none can, it names the missing capability and target. `catalog workspace reset` without `--target` picks the first provider in catalog order.
- b0ccea9: Explicit app target names now determine the folder under apps/. Use a blank target name to keep the catalog default folder.
  
  `--target server/api:server-http-api` now generates `apps/api`. To add modules to an existing `apps/server-api` app, use `--target server/:server-http-api`. If a later add reports a conflict with an existing named app, include that app's target in the same command.
  
  For a previously generated custom app, move it to the new folder and update any workspace paths, imports, or scripts that reference the old folder before running `add`. The workspace package name stays the same.
  
  In custom catalogs, a required child module must support every target its parent supports. Widen the child's support or make it optional if it applies only to some targets.
- 5291ab4: Generated API contracts no longer carry a `success` flag. The HTTP `Hello` response is `{ message }`, and the presence `setStatus` RPC returns nothing. A failure is the typed error, not `success: false`.
  
  **Migration:** `add` rewrites the shared contracts when it adds a server module, but it leaves an existing client alone. If your React client still reads `data.success`, for example in `src/components/rest-card.tsx`, delete that line, or run `add` again with the client's HTTP module selected to regenerate it.

### Patch Changes

- 776e985: New projects use Effect 4.1.6. Catalog authors should install Effect 4.1.6 with the matching @stack-effect/author release.
- 7106833: Generated projects and Recipe Builder previews omit empty layer placeholders when modules contribute real layers.
- 9b22295: Errors now say what failed on the first line and print why underneath, one `Caused by:` line per underlying error, instead of pasting the underlying message into the first line.
  
  ```text
  Could not load catalog source mine.
    Caused by: Could not fetch catalog from https://registry.example/v1.json.
    Caused by: Transport error (GET https://registry.example/v1.json)
  ```
- 95f7f7e: Reapplying Workshop Checklist now asks before replacing custom instructions.
- 5c8d9e4: Adding Graph Task Planner to an existing Publishable Library now uses the compiled export in the packed package.

## 0.20.0

### Minor Changes

- 6299be7: Generated projects now include root and workspace READMEs with local commands, an initial scaffold recipe, and a link to the Stack Effect documentation. `stack-effect add --yes` preserves user-edited READMEs.
  
  Catalog authors can use the `scaffoldRecipe`, `workspaceTargets`, `projectRoot`, and `runCommand` template tokens and the `hasApps` condition. Catalogs declare these capabilities only when their templates use them.
- fd8c8de: Use `stack-effect skill read` to print the bundled coding-agent guide or `stack-effect skill write` to install it in a repository.

## 0.19.0

### Minor Changes

- de319e6: Generated MCP servers can publish agent skills. Select `mcp-skill-workshop-checklist` to serve a workshop checklist and its packing-list template.
- 0e7b7ff: Generated chat uses Effect Chat to run up to 12 model rounds. CLI and RPC callers receive one start per tool call, summed usage when every round reports it, and a `max-iterations` finish at the limit. Stopping consumption of the generated app's stream now releases the active generation.
  
  The generated Foldkit client connects to `/chat-rpc` and re-enables input if an older server closes a turn without a finish event. Adding MCP tools reports a conflict when a customized driver might already supply a toolkit through an object spread.
  
  On the generated RPC server, each chat ID keeps its own memory and plan across turns. An invalid plan update leaves the current step unchanged.
  
  In existing apps, replace `AgenticLoopService` and `ChatTurnExtension` callbacks with an explicit prompt. Use `ai.stream({ prompt, toolkit })` for catalog events or `session.streamText({ prompt, toolkit, maxSteps })` for native Effect parts. The toolkit is optional for `ai.stream`. Existing queue consumers can use `ai.chat(prompt, toolkit)`. Handle a zero-step budget before calling Effect if your code accepts one.
  
  Update your driver or runtime before adding MCP modules. Once callers have migrated, remove the old Layer, both workflow files (`AgenticLoop.ts` and `ChatTurnExtensions.ts`), and their barrel exports. `stack-effect add` leaves obsolete files in place.
- e37f35f: Generated projects now use Effect 4.1.4, Vitest 5, and updated application and build tooling, with migrated crypto, MCP, Foldkit, and Alchemy code.
  
  TypeScript 7 projects with Oxlint now enable the strict Effect preset. Expected platform APIs use explicit allowlists; style suggestions stay visible as warnings. Bun projects use the hoisted linker for TypeScript declaration compatibility.
  
  `@stack-effect/author` now requires Effect 4.1.4. Update the Effect runtime packages together when upgrading an existing author project.
  
  Recipe Builder now treats None tooling selections as absent configuration when generating a preview.
  
  Adding Foldkit RPC, presence, or chat modules now reports a dependency conflict before writing files when an existing target uses a different Foldkit version. Upgrade Foldkit and migrate existing subscriptions to the 0.170 API before adding these modules.

## 0.18.1

### Patch Changes

- 3041aea: TypeScript composition now rejects conflicting values for the same object field instead of silently keeping the existing value, while allowing repeated contributions that differ only in formatting.
- a194358: Generated projects and catalog authoring now use Effect 4.0.6.

## 0.18.0

### Minor Changes

- f820f29: Target names now support nested directories while keeping npm package names flat.
  
  For example, `package/sdk/client` creates `packages/sdk/client` with the name `@repo/sdk-client`, and `server/sdk/api` creates `apps/sdk/server-api` with the name `server-sdk-api`. Additions use the same target name to find the existing package. Conflicting package names and overlapping package roots are rejected before files are written.
  
  Generated workspaces register package owners explicitly so nested template manifests do not interfere with dependency installation.
- 1665149: Catalog templates can select content based on the modules attached to a target with `module` and `noModule` conditions.
  
  Publishable libraries now use one `package.json` for workspace use and npm publication. Build before importing the library in the workspace, use `npm run dev` to watch changes, and run `npm run pack` or `npm publish` from the library directory.

### Patch Changes

- 674dea4: Skip unsupported target kinds when generating catalog authoring workspaces for Deno.

## 0.17.0

### Minor Changes

- 7f1b883: Generated projects and catalog authoring now use stable Effect 4.0.0.
  
  The author package requires `effect@4.0.0`. Update imports from `effect/unstable/*` to `effect/*`, using `effect/http-api` for HTTP API modules. `Effect.partition` now returns `[successes, failures]`.

## 0.16.0

### Minor Changes

- 3626e79: Compose catalogs with a repeatable `--catalog` flag. `init` and `create` save the selection to `stack.effect.json`, and later commands reuse it.
  
  For example, create a catalog project from the hosted author catalog:
  
  ```bash
  bunx stack-effect@latest create my-catalog --yes \
    --catalog official \
    --catalog author=https://stack-effect.lloydrichards.dev/registry/v1/author.json \
    --target catalog/registry:catalog-starter
  ```
  
  `add`, `graph`, `plan`, and `schema` read the saved `catalogs` list and reject a `--catalog` set that differs from it. Projects without `catalogs` keep using the official catalog. A selection without `official` gets no official tool defaults or Git module. `--yes` runs only official Finalize scripts; pass `--trust` to also run scripts from custom catalogs. `graph` labels each definition with its source when custom catalogs are selected, and `plan` output lists the loaded sources.
- 0b3946a: CLI commands now load the official catalog from the Stack Effect registry, so new targets and modules arrive without upgrading the CLI.
  
  `init`, `create`, `add`, `graph`, `plan`, and `schema` fetch the current catalog before any other work; `--help` and `--version` work offline. If the registry is unreachable, times out, or returns a server error, commands fall back to the last validated catalog in the user cache and print a warning to stderr:
  
  ```bash
  bunx stack-effect@latest add --target package/db:package-db-sqlite
  # catalog official (https://stack-effect.lloydrichards.dev/registry/v1/catalog.json): using cached data last validated at 2026-09-29T08:00:00.000Z.
  ```
  
  With no cached copy, the command stops before writing any files. New projects also include a `$schema` link in `stack.effect.json` for editor completion.

### Patch Changes

- 6e56c04: Report a missing or invalid `stack.effect.json` with its path instead of a generic "Config not found" error.

## 0.15.0

### Minor Changes

- 36bbf30: Scaffold Deno projects with Deno-managed dependencies, tasks, and standalone executable builds across supported targets and modules. Turbo workspace generation remains unavailable with Deno.

### Patch Changes

- 506a591: Keep generated Effect packages and APIs compatible with fresh Bun and pnpm installs.
- ef7f5dc: Generated Nix shells now provide Bun 1.4.2 and Node 24.
- 8ca68c2: Reject stale scaffolding plans before previewing or applying repository changes.
- 7ab827d: Keep optional CLI switches disabled when omitted, generate a Vite Plus toolchain compatible with the Effect compiler plugin, and keep terminal chat compatible with the generated Effect dependency baseline.

## 0.14.0

### Minor Changes

- 1cb5192: Add an optional Husky and lint-staged developer-experience module.

### Patch Changes

- d3529bd: Generated Todo recipes no longer include test files.
- 247daba: Generated server TypeScript configurations no longer compile source files directly from the optional AI package.
- 889802b: Add guides for building a first project, understanding repository changes, and using Stack Effect safely with coding agents ([#241](https://github.com/lloydrichards/stack-effect/issues/241), [#242](https://github.com/lloydrichards/stack-effect/issues/242), [#243](https://github.com/lloydrichards/stack-effect/issues/243)).
- c78ab14: The Builder preview now highlights JavaScript, dotenv, and Dockerfile contents correctly.
- b0f0c7f: Generated TypeScript projects now enable Effect's recommended and Effect-native diagnostics in language-service and Oxlint setups.
- d49dd22: Generated modules now use Effect-native platform, concurrency, schema, and runtime APIs without strict diagnostic warnings.

## 0.13.2

### Patch Changes

- c3a3545: Generated TypeScript 7 workspaces now use the tested TSGo, Vite+, Oxfmt, Oxlint, and Vitest toolchain versions.
- ff696ff: TypeScript 7 workspaces now activate the Effect language-service plugin from the root tsconfig.
- 8b26ecf: TypeScript 7 projects now configure VS Code to use the patched workspace TSGo server.

## 0.13.1

### Patch Changes

- c18bb82: Nx workspaces now support TypeScript 7 without failing during project discovery.

## 0.13.0

### Minor Changes

- 32d0e36: React projects can now scaffold a streaming browser Worker with Effect RPC, Atom RPC, schema validation, and scheduled progress updates.
- 4802960: Persistent Todo applications can now be scaffolded with typed HTTP and RPC CRUD APIs, a React client, and either SQLite or PostgreSQL storage.

  For example, create a full-stack SQLite Todo application with:

  ```bash
  bunx stack-effect@latest create todo-app --yes \
    --target package/db:package-db-sqlite,package-db-todo-repository \
    --target server/api:server-http-api-todos,server-http-rpc-todos \
    --target client-react/web:client-react-http-api-todos
  ```

- 935f120: New projects now default to Bun, TypeScript 7, Vite+, Oxlint, Oxfmt, and Vitest.

  Generated commands omit these choices when they match the defaults. To keep the previous TypeScript 6, Turbo, and Biome stack, pass the corresponding `create` or `init` options explicitly.

  The Recipe Builder uses the same defaults and keeps existing Nx shared links compatible by selecting TypeScript 6, which Nx currently requires.

- 6a9a5a8: Generated workspaces can now use Nx for package-based task orchestration and caching with Bun, npm, or pnpm.

  For example:

  ```bash
  bunx stack-effect@latest create my-app --monorepo nx
  ```

### Patch Changes

- e97badd: `stack-effect add` now prompts for a compatible database provider when an interactive module selection requires one.
- 42b6e1c: Generated workspaces now allow empty Vitest suites and avoid stale Biome and Vite configuration warnings.

## 0.12.1

### Patch Changes

- bfc168b: upgrade to effect v4-rc

## 0.12.0

### Minor Changes

- c4edf27: add oxfm module for formatting
- fda6228: add mcp server as a target with modules for tools, prompt and resources.

  example:

  ```bash
  bunx stack-effect@latest create my-mcp --target server-mcp/:mcp-tools
  ```

- c282695: add vite-plus module for managing monorepo using vite+

### Patch Changes

- 7da3e4b: allow targets to be added without module to recipe

## 0.11.1

### Patch Changes

- 8c9ba96: seperate biome into lint and format so it can be mixed

## 0.11.0

### Minor Changes

- 27c5d1b: render complete generated file contents during `init`, `create`, and `add` dry runs with `--show-files` (#108).

  For example:

  ```sh
  stack-effect init my-app --yes --dry-run --show-files
  ```

### Patch Changes

- 7869d25: missing JSX slots explicitly and avoids duplicate slot content on repeated application (#178).
- d524cad: generate Node-compatible shared, server, and CLI targets when the Node runtime is selected (#185).
- 14cb48d: shows all diagnostics for a conflicted path and requests a single conflict decision per file (#176)

## 0.10.0

### Minor Changes

- 6387aec: The `init` and `create` commands now support TypeScript 6 and 7 selection with `--typescript`.

  For example:

  ```sh
  stack-effect init my-app --typescript 7
  ```

### Patch Changes

- dac44ba: New projects now apply the patch for their configured Effect TypeScript integration during dependency installation.
- bf07e7c: fix the workspace import for npm packages

## 0.9.0

### Minor Changes

- 1c363c1: add module capabilities for module validation
- cc243fc: add `db-sqlite` module
- 36ad3e1: Extract DevTools into its own module for each target
- 2022bfc: add `db-sql-postgres` module
- e8a2769: dry-run and plan previews show the equivalent `stack-effect create` command for the selected scaffold.

  For example, a preview can show `stack-effect create my-app --target server/api:server-http-api` so the same scaffold can be repeated non-interactively.

- bbfaa1a: add create command to one-shot create a scaffold in a green-field project

### Patch Changes

- 1a7ee05: bump effect in catalog to v4-beta.93
- 2de0386: `stack-effect add` ignores selected modules that are not supported by the edited target.
- 03b1258: empty or punctuation-only target names resolve to catalog defaults instead of generating punctuation-only target paths.
- 9dfd158: Refactor recipe target handling so `--target` works consistently across `create`, `add`, and catalog workspace commands.

  This also removes older command surface that was replaced by the unified recipe flow, including `stack-effect create --from ...` and the file-input `stack-effect plan -f ...` usage. Use explicit `--target <targetKind>/<targetName>:<moduleId>[,...]` inputs for non-interactive scaffolding and pipe structured plan input through stdin for `stack-effect plan`.

- d78a24d: dry-run previews skip conflicted planned paths instead of failing because conflict decisions are missing.
- ea7cc10: fix RPC chat stream lifetime by providing the client layer across the full stream
- 47868de: fix the Foldkit Vite plugin import to use the named `foldkit` export
- 6d4acb1: use the shadcn components for messages and markers for the ChatBox
- 8844b46: provide which env need to be added in the nextStep to the user

## 0.8.0

### Minor Changes

- 951e712: add `terminal-chat-command` modules which adds an interactive chat app in the cli app
- 91b5f69: add `chat-cli-driver` and `chat-ask-command` modules

### Patch Changes

- 3158d40: define a semantic guide for catalog IDs and align it across all current modules and targets.
- 0cf68fc: fix confirmation tui width when lots of modules added
- 48e3d5f: fix chat CLI scaffolding creating duplicate CLI apps

## 0.7.0

### Minor Changes

- 693ab31: add chat-managed-runtime module for managing multiple chat sessions
- f5f3ed2: add catalog workspace flow for working on catalog change

### Patch Changes

- 41729af: improve the agentic loop with a service and cleaner events mailbox
- ac4a390: simplify the chat interface and stream parts

## 0.6.0

### Minor Changes

- [#138](https://github.com/lloydrichards/stack-effect/pull/138) [`174784e`](https://github.com/lloydrichards/stack-effect/commit/174784eeb9eb373bb519150aa91ed594d1db2479) Thanks [@lloydrichards](https://github.com/lloydrichards)! - add new Toolkits for the ai module

  - **DateTimeToolkit** <- provides functions for working with dates and times
  - **MathToolkit** <- provides functions for mathematical operations
  - **MemoryToolkit** <- provides functions for working with memory and data storage
  - **PlanToolkit** <- provides functions for creating and managing plans and tasks
  - **WebFetchToolkit** <- provides functions for making web requests and fetching data from the internet

- [#131](https://github.com/lloydrichards/stack-effect/pull/131) [`94b927d`](https://github.com/lloydrichards/stack-effect/commit/94b927daa9b6c15a0663ef9652117eb173ee4649) Thanks [@lloydrichards](https://github.com/lloydrichards)! - add nix flake module for init devenv

- [#131](https://github.com/lloydrichards/stack-effect/pull/131) [`16231f0`](https://github.com/lloydrichards/stack-effect/commit/16231f0522ac4ecea7ffb768224891068cdd58e3) Thanks [@lloydrichards](https://github.com/lloydrichards)! - add devcontainer module for init devenv

### Patch Changes

- [#138](https://github.com/lloydrichards/stack-effect/pull/138) [`7d3f2db`](https://github.com/lloydrichards/stack-effect/commit/7d3f2dbcd228ff450a40e75ddc6b36cad09003b4) Thanks [@lloydrichards](https://github.com/lloydrichards)! - fix strip cross-target module from autoselect

- [#135](https://github.com/lloydrichards/stack-effect/pull/135) [`f7bf08b`](https://github.com/lloydrichards/stack-effect/commit/f7bf08be8e2e67bcf2e478712bd0aa64400eae49) Thanks [@lloydrichards](https://github.com/lloydrichards)! - add ModuleChild schema for nested module selection

- [#137](https://github.com/lloydrichards/stack-effect/pull/137) [`e5c249a`](https://github.com/lloydrichards/stack-effect/commit/e5c249a995490e6fe52ba5746a9ce34449b14a02) Thanks [@lloydrichards](https://github.com/lloydrichards)! - upgrade to effect@v4-beta.80 and use the new Crypto module

- [#135](https://github.com/lloydrichards/stack-effect/pull/135) [`35ea7e0`](https://github.com/lloydrichards/stack-effect/commit/35ea7e0fceeea60bead6680a32a089dc442f4b59) Thanks [@lloydrichards](https://github.com/lloydrichards)! - add Think toolkit as default toolkit for chat service

## 0.5.0

### Minor Changes

- [#130](https://github.com/lloydrichards/stack-effect/pull/130) [`2228396`](https://github.com/lloydrichards/stack-effect/commit/22283964ec26cfb503aa4d88f5d67b3640d5abe0) Thanks [@lloydrichards](https://github.com/lloydrichards)! - add `client-foldkit` target kind.

  Includes four feature modules:

  - `http-api-foldkit-client`
  - `http-rpc-foldkit-client`
  - `ws-presence-foldkit-client`
  - `chat-foldkit-client`

  also added new deterministic AST-based composition via new `ts-object-field` and `namespaceImport` contribution primitives.

- [#128](https://github.com/lloydrichards/stack-effect/pull/128) [`9959c69`](https://github.com/lloydrichards/stack-effect/commit/9959c69e3dd53d1a9ff2e22e22332abf9a1f2004) Thanks [@lloydrichards](https://github.com/lloydrichards)! - add JSX slot injection system and upgrade client templates to shadcn components.

### Patch Changes

- [#127](https://github.com/lloydrichards/stack-effect/pull/127) [`1983994`](https://github.com/lloydrichards/stack-effect/commit/198399421bbd7966425a9918aead48882cf358ef) Thanks [@lloydrichards](https://github.com/lloydrichards)! - correct shadcn config filename and deduplicate finalize scripts

- [#129](https://github.com/lloydrichards/stack-effect/pull/129) [`4a3acc8`](https://github.com/lloydrichards/stack-effect/commit/4a3acc84f5a1573962d3f5f1394bd61c28c04bea) Thanks [@lloydrichards](https://github.com/lloydrichards)! - rename `client` target kind to `client-react` and prefix client module IDs with `react`

  - `http-api-client` becomes `http-api-react-client`
  - `http-rpc-client` becomes `http-rpc-react-client`
  - `ws-presence-client` becomes `ws-presence-react-client`

- [#125](https://github.com/lloydrichards/stack-effect/pull/125) [`6204bc1`](https://github.com/lloydrichards/stack-effect/commit/6204bc169ba45bc8beee080d9221f60bdd2d6a01) Thanks [@lloydrichards](https://github.com/lloydrichards)! - update cli version to use package version

## 0.4.0

### Minor Changes

- [#124](https://github.com/lloydrichards/stack-effect/pull/124) [`c5d0872`](https://github.com/lloydrichards/stack-effect/commit/c5d0872dcdaa00f974978d749ce7ceea8d004a57) Thanks [@lloydrichards](https://github.com/lloydrichards)! - add `schema` command to serialize the catalog and plan input schema, closes [#109](https://github.com/lloydrichards/stack-effect/issues/109)

  Outputs a JSON object with the full catalog (targets, modules, dependencies, implications) and a JSON Schema for the `plan` command's stdin input. Designed for LLMs, CI pipelines, and external tooling to discover available scaffolding options programmatically:

  ```bash
    # Dump catalog and plan input schema
    stack-effect schema

    # Pipe into jq for inspection
    stack-effect schema | jq '.catalog.targets'
    stack-effect schema | jq '.planInput'
  ```

- [#120](https://github.com/lloydrichards/stack-effect/pull/120) [`8cb7e00`](https://github.com/lloydrichards/stack-effect/commit/8cb7e00c4d3405e5103b6914ae2fac73aad21e3e) Thanks [@lloydrichards](https://github.com/lloydrichards)! - add contextual next-steps output, closes [#107](https://github.com/lloydrichards/stack-effect/issues/107)

- [#124](https://github.com/lloydrichards/stack-effect/pull/124) [`4d0ee6b`](https://github.com/lloydrichards/stack-effect/commit/4d0ee6be4927fad4695b6d5713372f5afbe6b57e) Thanks [@lloydrichards](https://github.com/lloydrichards)! - add `plan` command for non-interactive blueprint and plan generation, closes [#102](https://github.com/lloydrichards/stack-effect/issues/102)

  Reads a Selection + optional config from stdin, runs the Blueprint → Plan pipeline, and outputs structured JSON. Supports three output formats for different consumers:

  ```bash
    # Pipe a selection to get raw plan output
    echo '{"selection":{"targets":[{"kind":"server","name":"api"}]}}' | stack-effect plan --root ./my-app

    # Get an LLM-friendly format with resolved file contents
    echo '{"selection":{"targets":[...]}}' | stack-effect plan -f llm

    # Get a visual tree summary
    echo '{"selection":{"targets":[...]}}' | stack-effect plan -f tree
  ```

- [#118](https://github.com/lloydrichards/stack-effect/pull/118) [`17a665e`](https://github.com/lloydrichards/stack-effect/commit/17a665ee3a231fb8e25189563c4c3716a91b471d) Thanks [@lloydrichards](https://github.com/lloydrichards)! - add progressive disclosure of scripts to be run for opt out, closes [#103](https://github.com/lloydrichards/stack-effect/issues/103)

- [#121](https://github.com/lloydrichards/stack-effect/pull/121) [`6227123`](https://github.com/lloydrichards/stack-effect/commit/62271234bda993285cdc299ac2e5e915d0f4dae3) Thanks [@lloydrichards](https://github.com/lloydrichards)! - add Layout and Panel helpers for responsive composition

## 0.3.0

### Minor Changes

- [#116](https://github.com/lloydrichards/stack-effect/pull/116) [`98ad4f6`](https://github.com/lloydrichards/stack-effect/commit/98ad4f625e537486c42f7a8eab35b424657bb5cf) Thanks [@lloydrichards](https://github.com/lloydrichards)! - add git init module and flags, closes [#106](https://github.com/lloydrichards/stack-effect/issues/106)

- [#116](https://github.com/lloydrichards/stack-effect/pull/116) [`4ad8be8`](https://github.com/lloydrichards/stack-effect/commit/4ad8be824cf72da690e111d248e2d9ab11801733) Thanks [@lloydrichards](https://github.com/lloydrichards)! - init now creates a subdirectory from the project name

  The 'init' command uses the positional name to create and write into a subdirectory, and '.' initializes in the current directory using the folder name as the project name:

  ```bash
      # Create a new project in ./my-app
    stack-effect init my-app --yes

    # Initialize in the current directory, deriving name from folder
    cd my-app && stack-effect init . --yes

    # Create in a specific parent directory
    stack-effect init my-app --yes --root /tmp
  ```

- [#115](https://github.com/lloydrichards/stack-effect/pull/115) [`aeecb7e`](https://github.com/lloydrichards/stack-effect/commit/aeecb7ea97fa647c50382f559f3ab91de9a2c56b) Thanks [@lloydrichards](https://github.com/lloydrichards)! - add oxlint (linter) and dprint (formatter) modules

### Patch Changes

- [#112](https://github.com/lloydrichards/stack-effect/pull/112) [`27fc011`](https://github.com/lloydrichards/stack-effect/commit/27fc0116fbc388f7fcbaa0b01b1444cc01c10959) Thanks [@lloydrichards](https://github.com/lloydrichards)! - add a KeyBinding abstraction to ensure input processing and hints align

- [#113](https://github.com/lloydrichards/stack-effect/pull/113) [`35c5a64`](https://github.com/lloydrichards/stack-effect/commit/35c5a64799e2509a27b094e2935fb240a5cad531) Thanks [@lloydrichards](https://github.com/lloydrichards)! - append args to call or array literal

- [#113](https://github.com/lloydrichards/stack-effect/pull/113) [`23b5229`](https://github.com/lloydrichards/stack-effect/commit/23b522960e82b962b8b416aed84531de7f02f11a) Thanks [@lloydrichards](https://github.com/lloydrichards)! - preserve existing file contents on modify

## 0.2.0

### Minor Changes

- [#99](https://github.com/lloydrichards/stack-effect/pull/99) [`d76bf2d`](https://github.com/lloydrichards/stack-effect/commit/d76bf2df28071ff84e3ebd8317d082adce9c687b) Thanks [@lloydrichards](https://github.com/lloydrichards)! - Add CLI target module and file contributions

  - Add `hello-command` module to the CLI target with a hello-world subcommand
  - Wire module into the CLI entrypoint via `ts-call-arg` composition contribution
  - CLI target now supports incremental module additions:
    ```sh
    bunx stack-effect@latest add --target cli/app:hello-command
    ```

- [#98](https://github.com/lloydrichards/stack-effect/pull/98) [`d12bbc8`](https://github.com/lloydrichards/stack-effect/commit/d12bbc8d92fff766e8afce40a2a3b2f4b8e4f4f3) Thanks [@lloydrichards](https://github.com/lloydrichards)! - Improve consistency and usability of TUI prompt components

  - Standardize submitted state across all prompts: `✔ <bold message> <cyan value>`
  - New `MultiSelect` component with checkbox UI, per-row descriptions on highlight, green selected rows, and `a` to toggle all
  - Refactor `Confirm` to support scrollable children viewport sized to terminal height, replacing the alternate screen buffer approach that clipped on small terminals

## 0.1.1

### Patch Changes

- [#95](https://github.com/lloydrichards/stack-effect/pull/95) [`ee38545`](https://github.com/lloydrichards/stack-effect/commit/ee3854564a7df294b8dcf03c8431e75f759e616c) Thanks [@lloydrichards](https://github.com/lloydrichards)! - move runtime dependecies to devDep

## 0.1.0

### Minor Changes

- [#92](https://github.com/lloydrichards/stack-effect/pull/92) [`42968c4`](https://github.com/lloydrichards/stack-effect/commit/42968c4f37d95bbca9d6fa85e3c62db02c4be60a) Thanks [@lloydrichards](https://github.com/lloydrichards)! - setup repo for publishing npm package

### Patch Changes

- [#94](https://github.com/lloydrichards/stack-effect/pull/94) [`9ca99f2`](https://github.com/lloydrichards/stack-effect/commit/9ca99f2dba1232699ecec3bb7ef47ecc2ea1ab12) Thanks [@lloydrichards](https://github.com/lloydrichards)! - make the cli executable
