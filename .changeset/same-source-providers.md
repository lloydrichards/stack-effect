---
"stack-effect": patch
---

Interactive `add` now offers only the capability providers that every module needing them on a target can reference, so an official module is never offered a custom catalog's provider. `create`, `add --target`, and `plan` reject an explicitly selected provider from such a catalog in the same way.
