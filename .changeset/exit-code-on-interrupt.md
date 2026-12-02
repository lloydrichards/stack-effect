---
"stack-effect": patch
---

Interrupted prompts exit with code 130. `add --yes` requires `--target`, and `init --yes` on an initialized project exits with an error. Run `init` interactively to re-initialize. Pressing Esc at a text prompt validates the default before submitting it.
