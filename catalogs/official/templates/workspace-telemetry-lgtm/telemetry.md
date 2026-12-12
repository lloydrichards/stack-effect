## Start and stop local Grafana

From the workspace root, start the collector and Grafana in Bash:

```bash
docker compose -p "${PWD##*/}-telemetry" -f compose.telemetry.yaml up -d --wait
```

Open [Grafana Explore](http://127.0.0.1:3300/explore). Configure your application's OTLP/HTTP exporter to send to `http://127.0.0.1:4318`. To inspect a rejected request from a Bun or Node Hello server, follow the [exporter and counter walkthrough](https://stack-effect.lloydrichards.dev/getting-started#connect-a-generated-server).

Stop the same Compose project from the workspace root:

```bash
docker compose -p "${PWD##*/}-telemetry" -f compose.telemetry.yaml down
```

The named volume keeps your telemetry between runs. If the directory name cannot be used as a Compose project name, pass the same unique lowercase name to both commands.
