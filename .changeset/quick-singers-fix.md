---
"stack-effect": minor
---

Set `HELLO_RATE_LIMIT=60` to cap `GET /hello` at 60 requests per minute per server process or Cloudflare Worker isolate. The limit is off by default. [#418](https://github.com/lloydrichards/stack-effect/issues/418)
