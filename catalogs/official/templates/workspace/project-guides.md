# Project guides

[Browse the guides in this checkout](./), or run `rg --files .docs` from the workspace root. Telemetry modules add their instructions to `.docs/development/telemetry.md`.

You can edit guide headings and text. Keep the HTML comments around each section so `stack-effect add` recognizes your edits when it adds another section.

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
