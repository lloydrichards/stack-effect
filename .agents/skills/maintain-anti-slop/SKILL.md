---
name: maintain-anti-slop
description: Import or update vendored Oxlint plugins, preserve local adaptations and verify rule registration in Stack Effect.
---

# Maintain the anti-slop plugins

Start with [provenance](../../../tools/oxlint/anti-slop/UPSTREAM.md), the [shared preset](../../../tools/oxlint/anti-slop.json) and the [lint contract](../../../.okf/architecture/lint-rollout.md). For an existing rule use [the ratchet](../ratchet-anti-slop-rule/SKILL.md).

1. Compare the recorded revision, local code and proposed source by rule ID, diagnostic, option schema and helpers. Record licenses, exact revisions, dependency changes and local deviations.
2. Port only the needed files. Preserve import resolution, protected service paths, typed schema exports, named operations and changed-line support. Keep model reviews separate.
3. Add one rejected example followed by a valid near miss in [examples.json](../../../tools/oxlint/examples.json). Exercise aliases, shadowing and legitimate boundaries. Register the rule with its plugin and in the shared preset. Check the [generated probe](../../../apps/cli/e2e/language-service.test.ts) and the [generated profile](../../../tools/oxlint/generated-catalog.json).
4. Run `bun run lint:rules`. Confirm the actual runner detects the intended diagnostic. Compare `bun run lint:audit --json` before and after the change. Apply the ratchet for repository coverage. Validate generated workspaces before enabling errors in catalog CI.
5. Update the contract and provenance, then run repository checks, the affected tests and the CLI language-service E2E probe.

Adapted from [effect-atproto](https://github.com/lloydrichards/effect-atproto/tree/2e5a380e/.agents/skills/maintain-anti-slop).
