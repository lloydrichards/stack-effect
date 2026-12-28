---
name: ratchet-anti-slop-rule
description: Measure anti-slop findings, fix one cause at a time and expand lint coverage in Stack Effect or its generated catalog.
---

# Ratchet a lint rule

Read the [lint contract](../../../.okf/architecture/lint-rollout.md) and [coding taste](../../TASTE.md). Identify a regression the rule catches and a legitimate near miss. Use [maintain-anti-slop](../maintain-anti-slop/SKILL.md) for plugin changes.

## Measure

Run from the repository root.

```sh
bun run lint:rules
bun run lint:audit --json
bun run lint:ratchet --rule anti-slop-effect/no-manual-tagged-union --area catalog
```

The inventory runs the [shared profile](../../../tools/oxlint/anti-slop.json) over complete files, including areas where the [repository config](../../../.oxlintrc.json) narrows a rule. Compare the options as well as the severity. For example the repository protects named service implementation paths. The shared profile checks local constructor names.

Use the JSON counts to pick one owner and one cause. Inspect examples even when another owner has zero findings. A failed scan or an absent owner gives no evidence of a clean area. For native rules, use the type-aware runner with a temporary config and verify a failing example before counting.

## Increase coverage

1. Keep clean areas at full error severity. For a new wrapped JS rule with outstanding findings, use `["error", {"mode":"changed"}]` in a narrow repository override. Retain the rule's semantic options. Use full-file overrides for native rules.
2. Use the immediate parent SHA for a stack with `ANTI_SLOP_BASE=<sha> bun run lint`. Local runs compare to HEAD and include new files. A failed Git diff checks every line.
3. Fix a small related batch. Preserve error channels, ordering and resource lifetime. Add a counterexample for a false positive. Avoid new suppressions or larger ignore patterns to meet a count.
4. Recount the same targets. At zero, remove the changed-line option or expand the full-file override. At global zero inherit the shared error setting. Check for later overrides.
5. Run `bun run check` and the affected workspace tests. Report counts before and after, coverage gained and remaining examples.

For generated code follow [catalog-workspace](../catalog-workspace/SKILL.md). Check complete rendered recipes. A template edit may affect multiple files or contributions. Keep source and test coverage separate.

Adapted from [effect-atproto](https://github.com/lloydrichards/effect-atproto/tree/2e5a380e/.agents/skills/ratchet-anti-slop-rule) and [anti-slop](https://github.com/K-Mistele/anti-slop/tree/82550e36/skills/ratchet-anti-slop-rule).
