---
"stack-effect": patch
---

Conflicts now name the target or module that raised them, including modules that `add` pulled in as dependencies. The conflict prompt, the Plan tree, and dependency-conflict errors show them next to each conflict in `--target` notation, with the workspace as `workspace/root`, and `plan --format llm` lists them per conflict:

```text
Cannot apply modules with required dependency conflicts at apps/server-api/package.json: effect (declared "4.1.4", requires "4.1.7") (from server/api:server-cluster-counter).
```
