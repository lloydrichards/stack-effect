---
"stack-effect": minor
---

Add Worker Tracing to Alchemy Worker deployments. It provides `Cloudflare.Telemetry()` to the Worker, so each request's Effect spans appear in its trace under Cloudflare Workers Observability:

```sh
stack-effect add --target cloudflare-worker/api:alchemy-worker-tracing
```

Cloudflare's default head sampling applies; pass `Cloudflare.Telemetry({ headSamplingRate: 0.1 })` in `alchemy.ts` to keep 10% of requests. Newly generated Workers provide their binding layers through a `WorkerBindings` merge call. A Worker generated before this release needs that call added before Worker Tracing can compose into it.
