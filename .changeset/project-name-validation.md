---
"stack-effect": patch
---

`init` and `create` now reject a project name that is not `.` or a single directory name, such as `a/b`, `../x`, or `-app`, with a readable message before planning. The interactive `init` name prompt applies the same rule.
