---
"stack-effect": minor
---

Add optional OpenAPI and Scalar documentation for server HTTP APIs. `server-http-api-openapi` serves the generated OpenAPI document at `GET /openapi.json`, and `server-http-api-docs` serves an interactive Scalar API reference at `/docs` using Effect's bundled Scalar build, so it works offline:

```sh
stack-effect add --target server/api:server-http-api-openapi,server-http-api-docs
```

Both document the domain `Api` and, when the Todo HTTP API is selected, merge in `TodoApi` so one document covers every endpoint. RPC routes and plain router routes have no OpenAPI description and are not included.
