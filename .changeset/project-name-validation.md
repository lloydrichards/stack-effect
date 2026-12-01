---
"stack-effect": patch
---

`init` and `create` now reject a project name that is not `.` or a single safe directory name, such as `a/b`, `../x`, `node_modules`, or `C:foo`, with a readable message before planning. The interactive `init` prompt and Recipe Builder apply the same rule.
