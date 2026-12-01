---
"stack-effect": patch
---

`catalog workspace reset` now refuses to remove a `--root` folder that is not empty and has no `.catalog-build-manifest.json`, and it exits non-zero when any generated file fails to write.
