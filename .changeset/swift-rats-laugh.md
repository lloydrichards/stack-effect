---
"stack-effect": minor
"@stack-effect/docs": minor
---

Select Local Grafana in Recipe Builder or add it to an existing workspace:

```sh
stack-effect add --target workspace/root:workspace-telemetry-lgtm
```

Start the generated `compose.telemetry.yaml` with Docker Compose to inspect OTLP traces, metrics, and logs in Grafana.
