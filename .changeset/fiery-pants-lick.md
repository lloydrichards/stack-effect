---
"stack-effect": patch
"@stack-effect/author": patch
---

Generated projects and catalog authoring now use Effect 4.2.0. If `add` reports a dependency conflict, update your Effect packages and `@effect/platform-node-shared` override together before retrying. Existing Foldkit projects that use npm also need the scoped Foldkit and Vite plugin overrides from a fresh scaffold ([#547](https://github.com/lloydrichards/stack-effect/issues/547)).
