---
"stack-effect": patch
"@stack-effect/author": patch
---

Generated projects and catalog authoring now use Effect 4.2.0. `add` reports old Effect pins before writing a new target. Update your Effect packages and `@effect/platform-node-shared` override together before retrying. When adding Foldkit with npm, apply the scoped overrides reported by `add` ([#547](https://github.com/lloydrichards/stack-effect/issues/547)).
