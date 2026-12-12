# {{stack:packageName}}

Effect HTTP API running on Cloudflare Workers, with contracts from `@repo/domain`.

See the [project README]({{stack:projectRoot}}/README.md) for installation and workspace commands.

`src/Api.ts` defines the worker HTTP layer. Run `{{stack:runCommand}} type-check` from this directory to check TypeScript.

{{stack:#if module=alchemy-worker-deployment}}See the [deployment guide]({{stack:projectRoot}}/.docs/development/deploying.md) to add this Worker to the root stack and check its local URL.
{{stack:/if}}
