---
"stack-effect": patch
---

`init`, `create`, and Recipe Builder validate project names before planning. Use `.` for the current directory or one safe directory name, such as `my-app`. Project and target names that start with `-` are rejected, and Finalize quotes substituted project names.
