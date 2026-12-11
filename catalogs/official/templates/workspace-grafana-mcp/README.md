# Register Grafana MCP

Install the native [Grafana MCP v2.7.0 release](https://github.com/grafana/mcp-grafana/releases/tag/v2.7.0) and put `mcp-grafana` on the MCP client's PATH.

1. In the Grafana instance you want to query, create a dedicated service account with the **Viewer** role. Create a token and supply it to the MCP process through the client's secret or environment settings as `GRAFANA_SERVICE_ACCOUNT_TOKEN`.
2. Copy the single `grafana-local` entry from [grafana.example.json](grafana.example.json) into your client's MCP settings, preserving its other servers. Set `GRAFANA_URL` to the local Grafana URL printed by `telemetry:up` or an existing authenticated Grafana instance. The MCP queries Grafana's API; an OTLP collector URL only receives application uploads.
3. Start the connection from the client and list its tools. The example enables read-only datasource discovery, Prometheus, Tempo and Loki. Keep the Viewer token outside version control, separate from OTLP export headers.

To investigate an instrumented Hello request:

- Use `query_prometheus` on the Prometheus datasource to find `hello_rate_limit_rejections_total` for your service in the request time window.
- Use `search_tempo_traces` to find `GET /hello` with status 429 in that window. Retrieve the trace with `get_tempo_trace` and record the HTTP span's trace and span IDs.
- Use `query_loki_logs` to find `Hello request rate-limited` for that service and both IDs. Keep these request-specific IDs out of metric labels.

The local LGTM datasource UIDs are `prometheus`, `tempo`, and `loki`. For another Grafana instance, discover the corresponding datasource UIDs first.
