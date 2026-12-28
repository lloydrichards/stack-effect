---
okf_version: "0.2"
---

# Stack Effect knowledge

- [Domain vocabulary](domain/index.md) defines canonical terms and invariants.
- [Architecture](architecture/index.md) describes current ownership and behavior.
- [Authoring guides](guides/index.md) explain how to extend the catalog.
- [Research](research/index.md) records investigations, alternatives, and their evidence.

Start with the [scaffold lifecycle](architecture/scaffold-lifecycle.md) to trace an operation. The [repository state decision](architecture/plan-apply-repository-state.md) covers the handoff from Plan to Apply. The [catalog source selection decision](architecture/catalog-source-selection.md) covers source selection and Finalize consent. The [research index](research/index.md) identifies historical reports and proposals.

Validate with `bun run okf:check`, which runs the pinned `okf-graph validate .okf --json`. PR and release validation also reject graph and index warnings. Link to other bundle concepts in the body and record files outside the bundle as `sources` in the frontmatter. From a concept, link directly to another concept because the pinned validator reports links to `index.md` as unresolved. Check heading fragments manually. The gate verifies only the destination file.
