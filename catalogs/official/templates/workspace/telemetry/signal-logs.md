## Logs

Use `Effect.logInfo` for meaningful events and `Effect.annotateLogs` for structured fields such as operation and outcome. Log failures at the boundary that handles them. Keep credentials and sensitive payloads out of log messages and fields.

For `Otlp.layerFromConfig`, set `OTEL_LOGS_EXPORTER=otlp`. Search for a known event in your backend and use its trace or span ID to find the matching request when available.
