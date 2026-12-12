# Telemetry release checks

## Release the readers before changing the registry

Stage the CLI, authoring support and Recipe Builder in a reader-only release that still serves the previously published catalogs. Land the guarded catalog definitions in the subsequent registry release. A single docs deployment serves both Builder and the registry, so merging the entire change set into the first release would also promote the new definitions.

Before promoting that registry, rerun an unrelated `add --dry-run` with both the previous and the updated CLI against its staged URL. CLI 0.27.0 accepts the telemetry conditions but rejects the exporter's `requiredCall` guard when reading the registry. Ship readers that support `contribution:required-call` first, with the currently published official registry. Verify the released CLI and Recipe Builder before promoting the exporter. Publish the upgrade notice and complete the hosted check below before the first exporter release.

## Check the server exporters

The CLI E2E workflow generates Bun and Node servers for all eight signal combinations. Run its Collector check locally with the repository's pinned Nix packages.

```sh
collector=$(nix build --no-link --print-out-paths --inputs-from . nixpkgs#opentelemetry-collector-contrib)
nix develop --command python3 apps/cli/e2e/telemetry/receiver.py "$collector/bin/otelcol-contrib" bun
nix develop --command python3 apps/cli/e2e/telemetry/receiver.py "$collector/bin/otelcol-contrib" node
nix develop --command bun apps/cli/e2e/telemetry/devtools.ts
```

The receiver test decodes protobuf, checks per-target service identity and correlates each 429 log with its HTTP span. It also exercises malformed settings, rejected credentials, collector outages, stalled shutdown, and the limiter's 503 path.

## Qualify the first hosted release

Use a generated all-signals server and a hosted backend the operator has authorized for testing. Set its OTLP/HTTP base URL and credentials in the server environment, give the run a distinct `OTEL_SERVICE_NAME`, and start it with `HELLO_RATE_LIMIT=1`. Call `GET /hello` twice within a minute and record the service name and test window. Verify the rejection counter increment in the backend, find the matching 429 trace, and check that its span and trace IDs occur together on the rejection log. Record the sanitized queries and results on issue #587 before publishing the exporter.

## Qualify local Grafana

Run both commands from the repository root before releasing the local Grafana module. Install the workspace dependencies with `bun install`. Use Python 3, Bash, curl, a working Docker engine, rootless Podman, and the native `mcp-grafana` binary. The engine must be able to pull `docker.io/grafana/otel-lgtm:0.41.2`.

```sh
python3 apps/cli/e2e/telemetry/local_grafana.py docker /path/to/mcp-grafana
python3 apps/cli/e2e/telemetry/local_grafana.py podman /path/to/mcp-grafana
```

Each run generates a project and creates two disposable checkouts with the same directory name. It queries a generated server's `GET /hello` rejection through the project-owned MCP example using a temporary Viewer token. The test reads the counter, finds the 429 span by service and time, and matches the log by both IDs. It adds a second dashboard JSON to the running checkout and verifies that Grafana provisions it. It checks anonymous access and Viewer writes are denied, restarts the stack to read the same trace again, and verifies that port overrides keep the second checkout independently queryable. Cleanup removes the test containers and their volumes.

The first qualification used Docker 29.9.3, rootless Podman 6.1.4, and Grafana MCP 2.7.0. The generated `.gcx.yaml` and walkthrough queries also returned the metric, trace and matching log through gcx 1.8.0.
