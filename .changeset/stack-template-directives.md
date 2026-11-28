---
"stack-effect": minor
"@stack-effect/author": minor
---

Catalog templates now use directives such as `{{stack:projectName}}` and `{{stack:#if runtime=bun}}`. Other double braces pass through, so templates can include GitHub Actions or Helm expressions.

Upgrade the CLI and authoring tools together. In custom catalogs, add `stack:` after the opening braces of each Stack Effect token and conditional delimiter, then rebuild and republish the catalog. The public registry URL stays the same.
