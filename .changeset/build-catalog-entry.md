---
"stack-effect": minor
---

Build a TypeScript catalog entry on Node or Bun with `stack-effect catalog build`. The command validates the entry and writes v1 catalog JSON to stdout, ready to host as a catalog source. Effect logs and build errors go to stderr.

```sh
stack-effect catalog build registry.ts > catalog.json
```

See the [catalog publishing walkthrough](https://stack-effect.lloydrichards.dev/author/publish) for a complete example.
