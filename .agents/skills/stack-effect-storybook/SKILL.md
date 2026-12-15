---
name: stack-effect-storybook
description: Write, refactor, or audit Storybook stories in Stack Effect. Use for story structure, naming, JSDoc, Controls, Autodocs, interaction coverage, and agent-facing examples in the web and terminal workspaces.
---

# Stack Effect Storybook stories

Give each story one job. Readers should see the promised state on first load, know when to use it, and be able to copy the relevant code.

For an audit, leave files unchanged. Identify the story, what a reader sees, and the smallest useful correction. Prioritize misleading states, broken controls, and unusable examples over naming cleanup. For edits, apply the conventions to the affected stories and preserve published links.

## Choose the workspace

Run Storybook commands in the owning workspace. For changes, follow the [UI workflow](../../../apps/docs/STORYBOOK.md#change-the-ui). Use [component-docs](../component-docs/SKILL.md) to find existing examples and [write-stories](../write-stories/SKILL.md) for the installed version's authoring rules.

- **Web** — In `apps/docs`, mirror `app/components/` under `stories/components/`. Keep token comparisons in `stories/design/`. The [web preview](../../../apps/docs/.storybook/preview.tsx) uses CSF 3. Import `Meta` and `StoryObj` as types from `@storybook/react-vite`. Use `const meta = { … } satisfies Meta<typeof Component>`, then `export default meta` and `type Story = StoryObj<typeof meta>`. Use `satisfies Story` when another story reuses an inferred play function.
- **Terminal** — In `apps/cli`, cover CLI and `packages/tui` output with the [terminal preview](../../../apps/cli/.storybook/preview.ts) and CSF factories. Use `preview.meta()` and `meta.story()`. Give each prompt state or CLI path a public story ready for input. Put automated keyboard sequences in separate stories with `tags: ["!dev", "!manifest"]`. Use `terminalFor` to send keys and check output. See [AddTarget](../../../apps/cli/stories/commands/AddTarget.stories.ts) and the [CLI workflow](../../../apps/cli/AGENTS.md#preview-the-terminal-ui).

## Organize web examples

1. Check a real caller. Choose the smallest component that owns the behavior. Give distinct states separate stories, including empty, loading, disabled, and failure states where supported. Group examples when the comparison teaches a rule.
2. Set an explicit title such as `atoms/Badge`, `molecules/CodeBlock`, or `organisms/SiteHeader`. Inferred titles here add an unwanted `components/` group. Keep existing IDs and named exports. Use `name` for display text, for example `ErrorState` with `name: "Error"`.
3. Start new component files with `Default` for the typical state. Put the most useful variants next. When Storybook extracts the component API, agents see the first three available snippets in full and summaries for the rest.
4. Document the component's purpose, prop constraints, and defaults on the component. Use JSDoc above `meta` for a Storybook-specific introduction. It overrides the component description. Above a story, explain the choice in the first sentence. For example, “Set `multiple={false}` when choosing one option should clear the previous selection.” Skip comments that repeat the name.

## Choose args, render, or decorators

- **Prop variants** — Put shared defaults in `meta.args`. Override only what changes. Use realistic values and named variants. See [Badge](../../../apps/docs/stories/components/atoms/badge.stories.tsx).
- **Compound components** — Show child slots in a shared `render(args)`. Type extra inputs from the part that owns them. Use decorators for routers, providers, and width constraints. Keep reusable visual treatments in the component. See [DisclosurePanel](../../../apps/docs/stories/components/atoms/disclosure-panel.stories.tsx).
- **Editable state** — Use serializable args. Map simple choices to JSX or construct sets in the render. Use `useArgs` from `storybook/preview-api` to synchronize interactions with Controls. Keep React hooks in a separate component if the render uses Storybook hooks.
- **Fixed compositions** — Expose only controls that change the result. Use `control: false` to retain a documented prop and `table.disable: true` to hide the row. See [Tree](../../../apps/docs/stories/components/atoms/tree.stories.tsx).

## Exercise observable behavior

Give each new or changed interactive component a meaningful `play` path. Static variants can rely on render and accessibility checks. Keep full application workflows in the owning browser suite.

- Use `play: async ({ canvas, userEvent }) => …`. Query `canvas` directly by role and accessible name. For portals, use `screen` or scope the query to the owner document.
- Await actions and assertions. Import `expect` and `fn` from `storybook/test`. Check visible content, selection, focus, or accessible state. Forward callback spies through custom renders and verify calls. Check disabled controls with `toBeDisabled()`. See [RadioGroup](../../../apps/docs/stories/components/atoms/radio-group.stories.tsx).
- Keep the public canvas useful. If a test needs special setup or leaves a different state, use a separate `Should…` story with `tags: ["!dev", "!autodocs"]` and retain the default `test` tag. Return cleanup from `beforeEach` to restore storage or document state on unmount.
- Use request-free fixtures while the workspace lacks Mock Service Worker. Flag cases that need HTTP mocking. Avoid live services and replacing `fetch`. Reserve `sb.mock()` in the preview for non-network dependencies and configure their behavior in `beforeEach`.

## Verify the result

- **Canvas** — Change each editable control. Check the main keyboard path, focus, and relevant widths. Confirm that the Code panel shows the example readers see.
- **Docs** — Atoms, molecules, and organisms inherit Autodocs. Recipe Builder opts out with `tags: ["!autodocs"]` on its metadata. Docs leaves autoplay off by default. Render each public state directly. A story using `mount` inside `play` needs autoplay to render in Docs. Scope that exception to the story.
- **Agent examples** — The [manifest policy](../../../apps/docs/.storybook/story-policy.ts) publishes visible shared examples independently of Autodocs. Check the snippet for private fixtures, missing helpers, and omitted providers. Keep raw MDX in Docs for author-facing examples. Supply self-contained JSX to agents or use `!manifest` until the snippet is reusable. Follow the [feature opt-in rules](../../../apps/docs/STORYBOOK.md#share-examples-with-coding-agents) for Recipe Builder.
- **Tests** — Use [test-stories](../test-stories/SKILL.md). Run `npx storybook tools test run --changed` for uncommitted work, `npx storybook tools test run --changed main` for the branch, or omit the flag for the full suite. Keep accessibility failures enabled. Report what ran and any verification gaps.

To inspect shared examples, use the IDs returned by the first command in `apps/docs`.

```sh
npx storybook tools docs list --withStoryIds true
npx storybook tools docs show --id ui-base-badge
npx storybook tools docs show-story --storyId ui-base-badge--default
```
