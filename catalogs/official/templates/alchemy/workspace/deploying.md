## Preview and deploy a Cloudflare stack

Open `alchemy.run.ts` in the workspace root. Register each resource in `Applications` and return the URLs you want Alchemy to print. Keep any resources already registered there.

Check the declarations, then start the local stack from the workspace root.

```sh
{{stack:runCommand}} infra:check
{{stack:runCommand}} infra:dev
```

To deploy to Cloudflare, run `./node_modules/.bin/alchemy profile` and connect your Cloudflare account. Run `{{stack:runCommand}} infra:plan` to review the changes. When the plan matches what you want to deploy, run `{{stack:runCommand}} infra:deploy`. Both commands use the `dev` stage configured in the root `package.json`.
