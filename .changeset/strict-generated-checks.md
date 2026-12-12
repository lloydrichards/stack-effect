---
"stack-effect": patch
---

Run the generated root `check` command to lint and type-check the workspace. New projects report enabled Effect diagnostics as errors. Oxlint and Vite+ share the same commented rule groups, and Deno uses its native tasks. If your TypeScript 7 project pins `@effect/tsgo@0.68.1`, update it to `0.74.1` before adding targets from this catalog.
