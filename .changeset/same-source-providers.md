---
"stack-effect": patch
---

`create`, `add`, and `plan` resolve one capability provider per target that all requesting modules can reference. Interactive choices follow the same rule. If a required module brings in a provider that another requester cannot use, the error identifies that provider and the affected requesters.
