---
"stack-effect": patch
---

`plan` now keeps `selection.bindings` from stdin, so it plans the same Blueprint as `create --bind-target`, reports unused bindings, and includes `--bind-target` in its create command.
