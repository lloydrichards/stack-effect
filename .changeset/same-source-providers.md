---
"stack-effect": patch
---

Interactive `add` now offers an official module only the capability providers its catalog can reference, so a custom catalog's provider no longer appears in the provider prompt. `create`, `add --target`, and `plan` reject an explicitly selected provider from such a catalog in the same way.
