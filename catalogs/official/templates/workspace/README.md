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

Run `{{stack:runCommand}} check` from the workspace root. See the [project guides](.docs/README.md) for workspace commands and instructions for selected features.

## Environment setup

Open the environment example for the app or database package you want to run. From its directory, copy `.env.example` to `.env` if you don't already have one. Uncomment the settings you need and fill in credentials locally. After adding a module, copy its new settings into your existing `.env`. Commit the example so teammates can use it.

To list the current examples, including targets added after initial setup, run `git ls-files --cached --others --exclude-standard -- ':(glob)**/.env.example'` from the root. A browser app's `VITE_*` values are public.

## Initial scaffold recipe

From a separate parent directory, create a new `{{stack:projectName}}` directory:

```sh
{{stack:scaffoldRecipe}} --yes
```

This records the stack selection when this README was first generated. It does not include later code changes or targets added with `stack-effect add`. `@latest` and catalog updates can change the generated output.

See the [Stack Effect documentation](https://stack-effect.lloydrichards.dev) for CLI commands, targets, modules, and catalog options.
