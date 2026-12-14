# Registry asset deployment

The docs site is deployed through Vercel. The Vercel project root is `apps/docs`, where [`vercel.json`](vercel.json) disables Git-triggered deployments from `main`. Pull requests still get Vercel previews.

## Configure release access

Set the GitHub Actions variables `VERCEL_PROJECT_ID` and `VERCEL_ORG_ID` for the existing docs project. Set the `VERCEL_TOKEN` secret to a token that can deploy and promote that project. If deployment protection applies to staged URLs, enable Vercel Protection Bypass for Automation and set `VERCEL_AUTOMATION_BYPASS_SECRET` as a GitHub Actions secret. After merging the gate, confirm that the current production deployment stays in place. In GitHub, open **Actions → Release → Run workflow** and select `main`. Leave `publish_commit` blank. This rehearsal skips npm publishing. It promotes only when both package versions match npm `latest` and the staged registry and schema bytes match the assets already served in production. A passing run verifies staging, promotion, and the live HTTP checks before a breaking registry change lands.

## Release the registry

The [Release workflow](../../.github/workflows/publish.yml) opens the Changesets version PR. A versioned release of the CLI, authoring tools, or docs stages a production Vercel build without assigning the production domain. Add a Changeset for registry or docs changes that need to go live. Before deployment, CI renders the Bun and Node catalog starters and checks their dependency ranges against the CLI and author versions in the release manifests and the author's Effect peer. CI then runs the registry HTTP checks on the staging URL and compares its assets with the release build. The Release workflow queues pending runs so a routine push cannot replace a queued release. After Changesets publishes, CI waits for each expected npm `latest` version and its downloadable tarball, then promotes the verified deployment. After promotion, CI retries the production byte comparison and HTTP checks while the new responses propagate.

A failed staging check leaves production and npm untouched. If staging failed because the source needs a fix, merge the fix to `main`. Open **Actions → Release → Run workflow**, select `main`, and enter the full SHA of that commit in `publish_commit`. Release stages that commit and passes its existing package versions to Changesets. It rejects a SHA that differs from the commit selected by GitHub.

If publishing succeeds and promotion fails, rerun the release job for that commit. It stages the same source again and checks npm even if Changesets has nothing left to publish. Promotion rejects a candidate that is older than, or unrelated to, the Git commit on the current production deployment. The npm and registry transitions are separate, so installing the new CLI can briefly hit the previous registry.

The docs build writes the registry assets under `apps/docs/public/registry/v1/` and the schema under `apps/docs/public/schemas/v1/`. It refuses missing or stale catalog workspace builds. Production switches the assets and Recipe Builder together.

The build generates two Official catalog responses from the same definitions. The default `/registry/v1/catalog.json` uses file-conflict guards for create-only seeds and excludes add-ons that require replacing those seeds. The `?capability=create-only` request receives the full catalog. Release validation runs the baseline with the minimum supported CLI, currently 0.28.0, and checks that an add preserves an edited seed. The release gate compares both hosted responses with their build assets before promotion and after it. When rehearsing a rollback, check both URLs.

After a production deployment, check every asset:

```bash
bun run --cwd apps/docs check:registry https://stack-effect.lloydrichards.dev
```

For each asset, it checks a JSON `200` and `must-revalidate`. A cross-origin `If-None-Match` with the returned ETag must get a `304` that carries CORS headers, because browsers revalidate cross-origin. It also checks CORS on a cross-origin GET and on an `OPTIONS` preflight for both `If-None-Match` and `If-Modified-Since`. It also expects `404` for `/registry/v1/missing.json`, and exits non-zero on any failure. Run it against a publicly accessible Vercel preview before production. The current PR previews require Vercel SSO and return a `302` before the asset route runs, so their public HTTP behavior cannot be verified without a preview protection exception. A local docs build proves asset generation, not deployed response behavior.

Then prove the create path with a newly installed CLI:

```bash
bun run --cwd apps/cli verify:create-path
```

It installs `stack-effect@latest` in a temporary directory, creates a registry project from the deployed `author.json`, and checks that the saved sources are `official` and `author`. It then validates and builds the project's standalone catalog, and creates a second project that selects only that catalog. Pass another author URL or `--cli <npm spec>` to check a preview or a specific release.

To roll back a bad catalog, redeploy the previous known-good production deployment in the Vercel project's Deployments page. Run `check:registry` against it before resuming publication. If one asset alone is wrong, use the same rollback so every asset remains from one deployment. Then fix the source or generator and deploy a new build; do not edit generated assets by hand.
