---
"stack-effect": patch
---

Plan now fails with a clear error when a catalog plans a file at a path that is also a parent folder of another planned file, instead of failing partway through Apply with a repository-changed error.
