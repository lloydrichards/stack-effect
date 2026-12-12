# Register Grafana MCP

Install the native [Grafana MCP v2.7.0 release](https://github.com/grafana/mcp-grafana/releases/tag/v2.7.0) and put `mcp-grafana` on the MCP client's PATH.

1. In the Grafana instance you want to query, create a dedicated service account with the **Viewer** role. Create a token and supply it to the MCP process through the client's secret or environment settings as `GRAFANA_SERVICE_ACCOUNT_TOKEN`.
2. Copy the single `grafana-local` entry from [grafana.example.json](grafana.example.json) into your client's MCP settings, preserving its other servers. Set `GRAFANA_URL` to the local Grafana URL printed by `telemetry:up` or an existing authenticated Grafana instance. The MCP queries Grafana's API; an OTLP collector URL only receives application uploads.
3. Start the connection from the client and list its tools. The example enables read-only datasource discovery, Prometheus, Tempo and Loki. Keep the Viewer token outside version control, separate from OTLP export headers.

## Investigate an operation

Discover the datasource UIDs for your Grafana instance. Local LGTM provisions `prometheus`, `tempo`, and `loki`.

1. Use `query_prometheus` to inspect the feature's metric for your service and time window.
2. Use `search_tempo_traces` to find candidate spans for that service and operation. Retrieve a trace with `get_tempo_trace` and select the span that handled the event.
3. Use `query_loki_logs` to find the event's logs by service and both IDs from that span.

For a worked example, set `HELLO_RATE_LIMIT=1` on a fresh generated HTTP server that exports all three signals. Call `GET /hello` twice within a minute. Look up `hello_rate_limit_rejections_total`, find the `GET /hello` span with HTTP 429, and match `Hello request rate-limited` on its trace and span IDs. This procedure also works with a hosted Grafana instance.
