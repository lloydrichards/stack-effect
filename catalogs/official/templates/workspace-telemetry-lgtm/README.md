# Inspect local telemetry in Grafana

From the workspace root, start the local Grafana stack explicitly. It needs Bash, curl, and a running Docker engine or rootless Podman. To choose an engine, set `TELEMETRY_CONTAINER_RUNTIME=docker` or `podman`.

```sh
{{stack:runCommand}} telemetry:up
{{stack:runCommand}} telemetry:status
```

On first startup, set a Grafana admin password at the hidden prompt. For a noninteractive run, supply `GF_SECURITY_ADMIN_PASSWORD` through the process environment. Keep this credential private. The engine stores the container environment in its metadata. Log in as `admin` at the printed Grafana URL (default `http://127.0.0.1:3300`).

## Find an operation across signals

Set the service's `OTEL_EXPORTER_OTLP_ENDPOINT` to the OTLP/HTTP URL printed by `telemetry:up`. Start the service, exercise the operation you want to inspect, and open Grafana Explore. For a Stack Effect server, select the signals you need and add `server-telemetry-otlp` to that server.

1. In Prometheus, select the feature's metric and filter by service. Choose a time window containing the operation and allow time for export.
2. In Tempo, search the same service and window. Filter by the operation's span name or HTTP route and status when several traces match.
3. Open a matching span. In Loki, filter by service and that span's trace ID and span ID to find its logs. A metric sample can cover several requests.

## Add a dashboard

Save a Grafana dashboard JSON file under `observability/lgtm/dashboards/` with its own dashboard UID. Grafana scans the directory every 15 seconds while the stack runs. Open **Dashboards → Stack Effect** to find it. Edit the JSON in your project to update its panels. For local queries, use the datasource UIDs `prometheus`, `tempo`, and `loki`. The supplied `dashboards/hello.json` shows how to use all three.

## Worked example: investigate the Hello rate limiter

With all three signals enabled for the generated HTTP API and server exporter, start a fresh server with `HELLO_RATE_LIMIT=1` and the printed collector endpoint. Send both requests within the same minute:

```sh
curl -i http://127.0.0.1:9000/hello  # 200
curl -i http://127.0.0.1:9000/hello  # 429
```

1. Open **Dashboards → Stack Effect → Hello rate-limit investigation**. Set the service to the generated package name (e.g. `server-api`) or your `OTEL_SERVICE_NAME`. Set the time range around the two requests and allow a batch to arrive.
2. Check the rejection counter. A fresh series can start at one. Search the same service and window for `GET /hello` with status 429. Open a result and select its rejected HTTP span.
3. Paste both the trace ID and span ID into the dashboard to look up the matching `Hello request rate-limited` log. A metric bucket may contain several requests. Each span has its own log match.

### Query with gcx

Set `GRAFANA_SERVER` to the printed Grafana URL and supply a Viewer service-account token in `GRAFANA_TOKEN` through your environment. Run from the project root:

```sh
gcx metrics query 'hello_rate_limit_rejections_total{service_name="server-api"}' --config .gcx.yaml
gcx traces query '{ resource.service.name = "server-api" && name = "GET /hello" && span.http.response.status_code = 429 }' --since 15m --config .gcx.yaml
gcx logs query '{service_name="server-api"} |= "Hello request rate-limited" | trace_id="TRACE_ID" | span_id="SPAN_ID"' --since 15m --config .gcx.yaml
```

If you already ran an earlier scaffold that copied a single dashboard into the container, copy any custom dashboard JSON into the new directory. Recreate the container once using the steps below to attach the directory. Keep its data volume.

## Worktrees and storage

Each checkout owns a container and a named volume mounted at `/data`. The volume retains Grafana accounts and telemetry. For another checkout, set its ports before creating its container:

```sh
TELEMETRY_GRAFANA_PORT=3301 TELEMETRY_OTLP_PORT=4319 {{stack:runCommand}} telemetry:up
{{stack:runCommand}} telemetry:down
```

`status` and `down` find the checkout's container without port overrides. A subsequent `up` restarts it on its original ports. Changing the published ports or dashboard provider settings requires removing the stopped container by its exact name from `telemetry:status`. Keep the volume to reuse its data and original admin credential. To permanently delete local data, remove the stopped container, then explicitly remove its named volume using your container engine. Moving the checkout gives it a different local identity.

[LGTM development image](https://grafana.com/docs/opentelemetry/docker-lgtm/) · [gcx authentication](https://grafana.com/docs/grafana/latest/ai-tools/grafana-cli/gcx/authentication/)
