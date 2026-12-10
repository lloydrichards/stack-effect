---
"stack-effect": patch
---

Labs Web Fetch retries transient failures at most twice and returns the failure when `Retry-After` exceeds five seconds. [#418](https://github.com/lloydrichards/stack-effect/issues/418)
