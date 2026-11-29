---
"stack-effect": patch
---

Dry runs use the repository state captured during planning, and `add --dry-run` retries once if that state changes. Apply protects competing files and reports partial writes and cleanup failures. A write failure skips Finalize. Planning surfaces Finalize preparation errors, and scaffold output shows the next steps that apply.
