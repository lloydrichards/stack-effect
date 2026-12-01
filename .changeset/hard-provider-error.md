---
"stack-effect": patch
---

When a module hard-requires a capability provider that another module on the same target cannot reference, `create`, `add`, and `plan` no longer add a second provider and fail with "Multiple providers selected". They now name the provider the other module cannot use:

```text
... Ignored sql-custom from catalog custom, which official-repository cannot reference.
```
