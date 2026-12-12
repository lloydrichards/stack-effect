## Traces

Give traced operations stable names such as `TaskPlan.run`. Use a named `Effect.fn` for a reusable operation or `Effect.withSpan` to trace a specific Effect. Keep request IDs out of span names and use attributes for details you need to filter by.

For `Otlp.layerFromConfig`, set `OTEL_TRACES_EXPORTER=otlp`. Find the operation in your backend and inspect its duration, status, and child spans.
