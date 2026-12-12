---
"stack-effect": minor
"@stack-effect/docs": minor
---

Run a local Grafana stack to inspect OTLP traces, metrics, and logs. Select **Local Grafana** in Recipe Builder or add it from your project root.

```sh
stack-effect add --target workspace/root:workspace-telemetry-lgtm
bun run telemetry:up
```

Run `bun run telemetry:down` to stop Grafana and keep the stored data. The Compose file and its helper live under `tools/telemetry/`. Selecting traces, metrics, or logs adds export setup and signal-specific guidance to `.docs/development/telemetry.md`. Local Grafana, Effect DevTools, and Worker Tracing add their own sections there. Adding another telemetry module preserves your edits to the guide.
