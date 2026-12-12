# Export server telemetry

Set `OTEL_EXPORTER_OTLP_ENDPOINT` to the collector's OTLP/HTTP base URL in the server environment. For example, `http://127.0.0.1:4318` sends protobuf to the enabled paths under `/v1`. If the endpoint ends in `/team-a`, the server posts traces to `/team-a/v1/traces`. Leaving the endpoint unset disables export.

The service name defaults to this target's package name. Set `OTEL_SERVICE_NAME` to override it. Each server process generates a stable `service.instance.id` for its traces, metrics, and logs. This keeps cumulative counters separate across replicas sharing a service name. To supply your own identifier, set `OTEL_RESOURCE_ATTRIBUTES=service.instance.id=<unique-instance-id>` separately for each replica.

Supply authentication through `OTEL_EXPORTER_OTLP_HEADERS` in the deployment environment. This optional setting accepts comma-separated HTTP header pairs and percent-encoded values, for example `Authorization=Bearer%20TOKEN`. The server validates active settings on startup. A collector outage leaves the application serving requests.

## Change signals and sampling

`src/observability/Telemetry.ts` contains the exporter Layers selected when this module was added. Edit it to customize this server. To regenerate it, edit the `traces`, `metrics`, or `logs` booleans under `telemetry` in the root `stack.effect.json`, then add `server-telemetry-otlp` to this target again. Re-add each feature module whose instrumentation you want to regenerate, such as `server-http-api` for the Hello counter. Review the Plan before replacing a file you have edited. A project with all signals disabled starts with `Layer.empty`.

When adding traces, Stack Effect checks the server entry point for layers that could replace the OTLP tracer. Stock wiring and service-free startup hooks such as a local `Layer.effectDiscard(...)` compose automatically. If the Plan cannot determine what a Layer provides, for example an imported custom Layer, review the conflict in `src/index.ts`. A custom tracer that wraps the current tracer must delegate span creation to it for OTLP to receive the same spans. The stock DevTools layer does this automatically.

To sample 10% of root spans while respecting the parent decision, add `sampler: { ratio: 0.1, parentBased: true }` to the `OtlpTracer.layer` options. On shutdown each exporter gets Effect's three-second best-effort flush.

## Instrument a feature

Define an Effect metric in the module that owns the event. For example, to count successful Todo creates, define a counter beside `TodoRepository.create` and update it once after the create succeeds. Both HTTP and RPC calls then use the same counter. Use the existing operation span for correlation. Choose bounded metric attributes such as operation or outcome. Keep request IDs, user IDs and URLs out of metric labels.

The metrics exporter picks up Effect metrics in the server process. A feature can use `Metric.update` without importing the exporter. In a catalog template, gate the extra metric declaration, imports and updates on the stack's metrics selection.

## Worked example: find a Hello rate-limit rejection

Enable all three signals when generating the HTTP API and exporter. Set `HELLO_RATE_LIMIT=1` and restart the server. Use the port printed at startup.

```sh
curl -i http://127.0.0.1:9000/hello
curl -i http://127.0.0.1:9000/hello
```

The second request within one minute returns HTTP 429. Find `hello.rate_limit.rejections` for this service and time window. Search its `GET /hello` spans for HTTP 429, then match the trace and span IDs on the log message `Hello request rate-limited`.
