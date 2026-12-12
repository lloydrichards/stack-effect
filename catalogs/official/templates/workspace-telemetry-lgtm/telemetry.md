## Start and stop local Grafana

With Bash and Docker Compose installed, start the collector and Grafana from the workspace root:

```bash
{{stack:runCommand}} telemetry:up
```

Open [Grafana Explore](http://127.0.0.1:3300/explore). Configure your application's OTLP/HTTP exporter to send to `http://127.0.0.1:4318`. To inspect a rejected request from a Bun or Node Hello server, follow the [Grafana walkthrough](https://stack-effect.lloydrichards.dev/getting-started#find-the-rejected-request-in-grafana).

In Explore, use Tempo for traces, Prometheus for metrics, and Loki for logs. Select the service name set by your application and widen the time range if your first query returns no results.

Stop the same Compose project from the workspace root:

```bash
{{stack:runCommand}} telemetry:down
```

The Compose file lives at `tools/telemetry/compose.telemetry.yaml`. If an existing workspace still has `compose.telemetry.yaml` at the root, the scripts use that file. To adopt the new layout, move your Compose settings to `tools/telemetry/compose.telemetry.yaml` and remove the root copy.

The named volume keeps your telemetry between runs. The scripts use `<workspace-directory>-telemetry` as the Compose project name. If you need a different name, set `TELEMETRY_PROJECT_NAME` to the same unique lowercase value for both commands.
