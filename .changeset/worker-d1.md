---
"stack-effect": minor
---

Add D1 or Effect tracing to an Alchemy Cloudflare Worker. D1 applies migrations on `infra:dev` and `infra:deploy`, gives each Worker its own database, and adds a sample `/db/health` route. Tracing sends Effect spans to Cloudflare Workers Observability.

```sh
stack-effect add --target cloudflare-worker/api:alchemy-worker-d1,alchemy-worker-tracing
```

Existing Workers need composition anchors in `alchemy.ts`. See [Add D1 or tracing to a Worker](https://stack-effect.lloydrichards.dev/alchemy#add-d1-or-tracing-to-a-worker) for the upgrade and sampling settings.
