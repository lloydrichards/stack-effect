---
"stack-effect": patch
---

Adding the OTLP exporter preserves service-free startup hooks in the server Layer. If another Layer could replace the tracer, the CLI asks you to review the wiring and compose the tracers manually.
