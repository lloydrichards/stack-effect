---
"stack-effect": patch
---

Plan no longer reports files as modified when their composed entries are already present. Rerunning `add` with modules a project already has now shows those package manifests and composed source files as unchanged, matching what Apply writes.
