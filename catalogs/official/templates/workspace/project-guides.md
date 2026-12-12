# Project guides

For installation and package locations, see the [project README](../README.md).

For version-matched Effect APIs and coding conventions, see [Effect guidance](agents/effect-guidance.md).

## Commands

Run commands from the project root unless noted. For package-specific commands, see each workspace README.

| Command | Purpose |
| --- | --- |
| `{{stack:runCommand}} check` | Check workspace types and run the configured linter |
{{stack:#if monorepo}}| `{{stack:runCommand}} build` | Build workspaces that define a `build` script |
| `{{stack:runCommand}} type-check` | Check workspace TypeScript |
{{stack:/if}}{{stack:#if runtime=deno}}| `deno task dev:all` | Run workspace development tasks |
| `deno task build:all` | Build workspaces that define a `build` task |
| `deno task type-check:all` | Check workspace TypeScript |
| `deno task test:all` | Run tests in workspaces that define a `test` task |
{{stack:/if}}{{stack:#if lint}}| `{{stack:runCommand}} lint` | Lint source files |
{{stack:/if}}{{stack:#if format}}| `{{stack:runCommand}} format` | Format files |
{{stack:/if}}{{stack:#if test}}| `{{stack:runCommand}} test` | Run tests from a package that defines a `test` script |
{{stack:/if}}
## Guides

Run `rg --files .docs` from the workspace root to find project guides. You can edit the link labels and descriptions. Keep the Guides heading and link destinations so `stack-effect add` can find the entries.

<!-- stack-effect:guide -->
