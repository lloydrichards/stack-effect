---
"stack-effect": minor
---

Add optional OpenAPI and Scalar documentation for server HTTP APIs. `server-http-api-openapi` serves the generated OpenAPI document at `GET /openapi.json`, and `server-http-api-docs` serves an interactive Scalar API reference at `/docs` using Effect's bundled Scalar build without Scalar's hosted fonts, so the page loads without network access:

```sh
stack-effect add --target server/api:server-http-api-openapi,server-http-api-docs
```

Both document the groups listed in the server's `src/api/DocumentedApi.ts`. The domain `Api` groups are always there, and the Todo HTTP API adds its group whether it is added before or after the documentation modules. A server that already had the Todo HTTP API before this release needs `TodoGroup` added to `DocumentedApi.ts` by hand. RPC routes and plain router routes have no OpenAPI description and are not included.
