---
"stack-effect": minor
---

Generate OpenAPI for an Effect HTTP API at `/openapi.json` and an offline-capable Scalar reference at `/docs`.

```sh
stack-effect add --target server/api:server-http-api-openapi,server-http-api-docs
```

Both document the groups in `src/api/DocumentedApi.ts`. If your server already had Todo before upgrading, add `TodoGroup` to that file. See [Document your HTTP API](https://stack-effect.lloydrichards.dev/getting-started#document-your-http-api).
