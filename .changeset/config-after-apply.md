---
"stack-effect": patch
---

`init` and `create` now write `stack.effect.json` only after Apply succeeds, so a declined or failed run leaves no config behind and `create` can run again.
