# Investigate the Hello rate limiter

From the workspace root, start the local Grafana stack explicitly. It needs Bash, curl, and a running Docker engine or rootless Podman. To choose an engine, set `TELEMETRY_CONTAINER_RUNTIME=docker` or `podman`.

```sh
{{stack:runCommand}} telemetry:up
{{stack:runCommand}} telemetry:status
```

On first startup, set a Grafana admin password at the hidden prompt. For a noninteractive run, supply `GF_SECURITY_ADMIN_PASSWORD` through the process environment. Keep this credential private. The engine stores the container environment in its metadata. Log in as `admin` at the printed Grafana URL (default `http://127.0.0.1:3300`).

## Generate one rejection

Select all three telemetry signals and the OTLP server exporter. From a fresh server process, set `HELLO_RATE_LIMIT=1` and set `OTEL_EXPORTER_OTLP_ENDPOINT` to the endpoint printed by `telemetry:up` (default `http://127.0.0.1:4318`). Start your server. Send both requests within the same minute:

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

## Worktrees and storage

Each checkout owns a container and a named volume mounted at `/data`. The volume retains Grafana accounts and telemetry. For another checkout, set its ports before creating its container:

```sh
TELEMETRY_GRAFANA_PORT=3301 TELEMETRY_OTLP_PORT=4319 {{stack:runCommand}} telemetry:up
{{stack:runCommand}} telemetry:down
```

`status` and `down` find the checkout's container without port overrides. A subsequent `up` restarts it on its original ports. Changing published ports or reprovisioning dashboard files requires removing the stopped container by its exact name from `telemetry:status`. Keep the volume to reuse its data and original admin credential. To permanently delete local data, remove the stopped container, then explicitly remove its named volume using your container engine. Moving the checkout gives it a different local identity.

[LGTM development image](https://grafana.com/docs/opentelemetry/docker-lgtm/) · [gcx authentication](https://grafana.com/docs/grafana/latest/ai-tools/grafana-cli/gcx/authentication/)
