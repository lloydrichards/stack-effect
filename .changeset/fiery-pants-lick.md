---
"stack-effect": patch
---

New projects use Effect `4.2.0`. If `stack-effect add` reports an incompatible Effect pin, update your Effect packages and the `@effect/platform-node-shared` override together before retrying. When adding Foldkit with npm, apply any scoped overrides listed in the error. [#547](https://github.com/lloydrichards/stack-effect/issues/547)
