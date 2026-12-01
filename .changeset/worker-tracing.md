---
"stack-effect": minor
---

Add Worker Tracing to Alchemy Worker deployments. It provides `Cloudflare.Telemetry()` to the Worker, so each request's Effect spans appear in its trace under Cloudflare Workers Observability:

```sh
stack-effect add --target cloudflare-worker/api:alchemy-worker-tracing
```

Cloudflare's default head sampling applies. To keep 10% of requests, leave `Cloudflare.Telemetry()` as generated and set sampling on the Worker's props in `alchemy.ts`. Include `enabled: true` at both levels, because Worker props replace Alchemy's observability defaults:

```ts
export default Cloudflare.Worker(
  "cloudflare-worker-api",
  {
    main: import.meta.url,
    observability: {
      enabled: true,
      traces: { enabled: true, headSamplingRate: 0.1 },
    },
  },
  // ...
);
```

Newly generated Workers provide their binding layers through a `WorkerBindings` merge call. A Worker generated before this release needs two edits in its `alchemy.ts` before Worker Tracing can compose into it. Declare the merge call, and provide it to the Worker's init so the layers it collects reach the Worker:

```ts
const WorkerBindings = Layer.mergeAll(Layer.empty);

export default Cloudflare.Worker(
  "cloudflare-worker-api",
  { main: import.meta.url },
  Effect.gen(function* () {
    // ...
  }).pipe(Effect.provide(WorkerBindings)),
);
```
