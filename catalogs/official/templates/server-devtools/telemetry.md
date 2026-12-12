## Trace an app with Effect DevTools

Open the Effect DevTools trace viewer. In the server or CLI package you want to trace, set `DEVTOOLS=true` before running its development command. Make a request or run a command that creates a span, then look for the span in the viewer.

The tracer connects to `ws://localhost:34437` by default. If the viewer listens elsewhere, set `DEVTOOLS_URL` to its WebSocket URL in the same terminal.
