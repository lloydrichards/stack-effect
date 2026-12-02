---
"stack-effect": patch
---

`init` and `create` save `stack.effect.json` after Apply succeeds. Apply preserves executable permissions on replacements and reports a write failure if another process creates a file at a planned path before publication.
