# {{stack:projectName}}

A TypeScript workspace built with Effect. Runtime: `{{stack:runtime}}`. Package manager: `{{stack:packageManagerSpec}}`.

## Get started

{{stack:#if runtime=bun}}Use Bun 1.4.2 and Node.js 24 or later.{{stack:/if}}{{stack:#if runtime=node}}Use Node.js 24 or later and `{{stack:packageManagerSpec}}`.{{stack:/if}}{{stack:#if runtime=deno}}Use Deno 2.9.4.{{stack:/if}} Run from the project root:

```sh
{{stack:packageManager}} install
```

## Workspaces

{{stack:workspaceTargets}}

Shared compiler configuration lives in `packages/config-typescript`. Workspace READMEs describe local setup, configuration, and development commands.

{{stack:#if hasApps}}Complete any database or environment setup in those guides before starting the apps. Run development commands from each app directory, or use your monorepo tool to run the apps together.{{stack:/if}}

## Commands

Run `{{stack:runCommand}} check` from the project root to check workspace types and run the configured linter. Build and test commands run in workspaces that define the corresponding script. Without a monorepo tool, use the commands in each workspace README.

{{stack:#if monorepo}}| Command | Purpose |
| --- | --- |
| `{{stack:runCommand}} build` | Build workspaces |
| `{{stack:runCommand}} type-check` | Check workspace TypeScript |
{{stack:/if}}{{stack:#if runtime=deno}}| Command | Purpose |
| --- | --- |
| `deno task dev:all` | Run workspace development tasks |
| `deno task build:all` | Build workspaces |
| `deno task type-check:all` | Check workspace TypeScript |
| `deno task test:all` | Run workspace tests |
{{stack:/if}}
{{stack:#if lint}}- `{{stack:runCommand}} lint` lints source files.
{{stack:/if}}{{stack:#if format}}- `{{stack:runCommand}} format` formats files.
{{stack:/if}}{{stack:#if test}}When a package has tests, add a `"test": "vitest run"` script to its `package.json`. Run it from the package or use the workspace test command from the root.
{{stack:/if}}

## Initial scaffold recipe

From a separate parent directory, create a new `{{stack:projectName}}` directory:

```sh
{{stack:scaffoldRecipe}} --yes
```

This records the stack selection when this README was first generated. It does not include later code changes or targets added with `stack-effect add`. `@latest` and catalog updates can change the generated output.

See the [Stack Effect documentation](https://stack-effect.lloydrichards.dev) for CLI commands, targets, modules, and catalog options.
