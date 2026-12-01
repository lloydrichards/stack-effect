---
"stack-effect": minor
---

Tighten consent for custom catalogs. When a custom catalog is loaded, install, lint, and format now need `--trust`, because they run package.json scripts that the catalog can write. Without it, `--yes` skips them, and the interactive prompt leaves them unselected.

```sh
# Before: --yes ran install, lint, and format
stack-effect create my-app --catalog official --catalog labs=<url> --yes
# Now: add --trust, or run them yourself after reviewing the project
stack-effect create my-app --catalog official --catalog labs=<url> --yes --trust
```

Project and target names can no longer start with `-`, and Finalize commands quote the project name.
