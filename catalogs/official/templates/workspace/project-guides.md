# Project guides

For installation and package locations, see the [project README](../README.md).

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

## Guides

Run `rg --files .docs` from the workspace root to find project guides. You can edit their text and the links below. Keep the HTML comments so `stack-effect add` can recognize your edits.

<!-- stack-effect:guide -->
