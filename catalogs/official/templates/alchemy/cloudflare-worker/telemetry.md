## Find a deployed Worker trace

After deploying the Worker, send a request to its HTTP endpoint. Open the Worker's traces in Cloudflare Workers Observability. Select a sampled request to see its Effect spans.

Cloudflare's default sampling applies. To change the sample rate, set the Worker's observability options in its `alchemy.ts`. See [Worker tracing](https://stack-effect.lloydrichards.dev/alchemy#add-d1-or-tracing-to-a-worker) for the configuration.
