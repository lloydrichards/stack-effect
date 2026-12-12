## Export and verify telemetry

Check `stack.effect.json` for the selected signals and inspect the app's entry point for an exporter. An instrumented library can emit spans, metrics, and logs. Configure export in the application that runs the library.

For a Bun or Node server, follow the [Effect OTLP setup walkthrough](https://stack-effect.lloydrichards.dev/getting-started#connect-a-generated-server) to provide an exporter at the application boundary. With Effect's `Otlp.layerFromConfig`, set `OTEL_SERVICE_NAME`, point `OTEL_EXPORTER_OTLP_ENDPOINT` to your collector or hosted backend's OTLP/HTTP base URL, and enable each signal you want to export. Pass any required `OTEL_EXPORTER_OTLP_HEADERS` through your local environment or deployment secrets.

Run a request or command that exercises the instrumented code. In your backend, filter by service name and the time you ran it. If nothing arrives, check that the exporter layer is running, the receiver is reachable, and export is enabled for that signal.
