---
"stack-effect": patch
---

`init --yes` on an already initialized project now fails with a non-zero exit instead of printing "Aborted." and exiting 0. Re-run without `--yes` to re-initialize.
