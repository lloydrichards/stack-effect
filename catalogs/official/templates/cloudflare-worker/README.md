# {{stack:packageName}}

Effect HTTP API running on Cloudflare Workers, with contracts from `@repo/domain`.

See the [project README]({{stack:projectRoot}}/README.md) for installation and workspace commands.

`src/Api.ts` defines the worker HTTP layer. Run `{{stack:runCommand}} type-check` from this directory to check TypeScript.

{{stack:#if module=alchemy-worker-deployment}}Use the root infrastructure scripts to preview or deploy this worker. Register the target in `alchemy.run.ts` and configure your Cloudflare credentials before running `{{stack:packageManager}} run infra:plan` or `{{stack:packageManager}} run infra:deploy` from the project root.
{{stack:/if}}
