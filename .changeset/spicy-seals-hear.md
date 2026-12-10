---
"stack-effect": minor
---

The Labs receipt workflow retries temporary database write failures. If the server restarts during a retry delay, the workflow resumes from the same database. [#418](https://github.com/lloydrichards/stack-effect/issues/418)
