---
"stack-effect": patch
---

Plan now ignores a leading byte order mark when it compares a file with the catalog contents, as Apply does. A file that differs only by the mark is unchanged instead of a modify or a protected-file conflict, and a root `package.json` with a byte order mark no longer fails Apply when you skip a conflicting package manifest.
