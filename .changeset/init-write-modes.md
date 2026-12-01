---
"stack-effect": patch
---

`init` and `create` now keep the file mode when they override an existing file, so an executable script such as `.husky/pre-commit` stays executable. They also no longer replace a file that appears at a planned path while they write; that path is reported as failed instead.
