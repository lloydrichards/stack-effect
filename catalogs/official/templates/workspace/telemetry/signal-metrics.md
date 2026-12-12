## Metrics

Use `Metric.counter` for occurrences such as rejected requests. Define the instrument once and call `Metric.update` at the point where the event happens. Use labels with a bounded set of values, such as outcome. Keep request IDs out of metric labels.

For `Otlp.layerFromConfig`, set `OTEL_METRICS_EXPORTER=otlp`. Trigger the event, allow one export interval, then check the metric for the application's service name.
