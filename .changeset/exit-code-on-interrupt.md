---
"stack-effect": patch
---

Exit with code 130 when a prompt is interrupted, and make `add --yes` fail without `--target` instead of opening the target picker, so scripts and CI no longer read either as success.
