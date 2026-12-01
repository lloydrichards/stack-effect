---
"stack-effect": patch
---

On Windows, refuse a Finalize script whose project, target, or package name or path needs shell quoting, because `cmd.exe` would run `&` or expand `%VAR%` in it. Rename it or run Stack Effect in WSL.
