---
"stack-effect": patch
---

Generated projects include a root `check` command for lint and TypeScript. Oxlint and Vite+ share the same blocking rules, and Deno checks workspace code with its native tasks. Existing TypeScript 7 projects pinned to `@effect/tsgo@0.68.1` must update to `0.74.1` before adding targets from this catalog.
