---
"stack-effect": minor
---

Labs can scaffold an Effect UI client with Tailwind CSS v4. Vite prerenders the page for static hosting and the browser hydrates it. Add HTTP API Client to call a compatible Hello endpoint. [#548](https://github.com/lloydrichards/stack-effect/issues/548)

```sh
stack-effect create effect-ui-demo --catalog official --catalog labs \
  --target client-effect-ui/web:client-effect-ui-http-api \
  --target server/api:server-http-api
```
