---
"stack-effect": minor
"@stack-effect/docs": minor
"@stack-effect/author": minor
---

Select traces, metrics, or logs with repeatable `--telemetry` flags on `init` and `create`, or use the checkboxes in Recipe Builder. All signals default to off. Shared recipe URLs and copied commands preserve the selection.

```sh
stack-effect create orders --telemetry traces --telemetry logs --target server/api:server-http-api
```

Catalog authors can use a named `when` condition on a whole contribution. Upgrade the CLI before switching to a registry with guarded contributions.
