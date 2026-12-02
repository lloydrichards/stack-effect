---
"stack-effect": patch
---

`catalog workspace reset` requires a build manifest before clearing a non-empty directory and exits with an error if any generated file fails to write.
