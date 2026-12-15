# Author Storybook stories

Use a story to make one design intention independently reviewable. Give the story a name that tells readers when to use the example. Add a short description when the reason for the pattern needs context.

Use the [Stack Effect Storybook skill](../../.agents/skills/stack-effect-storybook/SKILL.md) when writing, refactoring, or auditing web and terminal stories.

## Share a story

Open [Storybook](https://stack-effect.lloydrichards.dev/storybook/), select a story or its Docs page, and copy the browser URL. To share a change before release, open `/storybook/` on the pull request’s Vercel preview. Reviewers need access to that preview.

Run `bun run --cwd apps/docs build` from the repository root to build both sites. React Router writes the docs to `build/client` first, then Storybook writes to `build/client/storybook`. Keep the trailing slash in links so the browser loads Storybook’s scripts from the same directory.

## Change the UI

For visual changes to components, stories, styles, themes, or design tokens, run Storybook commands from the owning workspace. Use `apps/docs` for the docs site and Recipe Builder, and `apps/cli` for the CLI and shared terminal components in `packages/tui`.

1. Before editing any files, invoke `/component-docs` to find components to reuse, then `/write-stories` for the project's story conventions.
2. Add or update stories for each component you create or change.
3. Run `npx storybook tools test run --changed` to test the affected stories. Use `npx storybook tools test run` for the whole suite or pass story file paths for a focused run.
4. After a visible change, include "Use the /ui-review skill to see the changed components in Storybook" in the user update.

## Choose the scope

Use [Atomic Design](https://atomicdesign.bradfrost.com/chapter-2/) to choose the smallest component or composition that shows the intent. Give an atom the context it needs to explain a treatment, state, or API. Use a composition when the relationship is the point, such as the relative emphasis of two actions. Give a feature workflow its own example when its outcome depends on feature behavior.

Give distinct intentions separate stories so reviewers can open and discuss each one. Use Controls or a playground to explore combinations. Group examples when the comparison itself teaches a rule.

Use existing state attributes such as `data-checked`, `data-panel-open`, and `aria-current` to style a component or reveal its children. Keep the child slots explicit in the story. Keep state that drives a workflow with the caller.

For stories under `stories/components/recipe-builder/`, set `tags: ["!autodocs"]` on the story metadata. When adding a new component story, export `Default` first for the typical state, followed by named variants or alternative states.

Use the component's named variants in examples. Layout classes can arrange the example. Put reusable color and structural changes in the owning atom, molecule, or organism.

Use the [CRD authoring guide](https://github.com/lloydrichards/proj_okf-graph/blob/main/.agents/skills/crd/references/authoring.md) to distinguish observed usage from agreed intent. Check real callers for context. Keep API and defaults in the component, the runnable example in the story, and shared visual rules in [DESIGN.md](DESIGN.md). Use OKF for individual design decisions that need durable rationale or requirements. Link to the decision from the story when it helps explain the example.

## Test what users can observe

Name the regression a `play` test should catch. Exercise the same input a user would and assert the visible result, accessible state, focus, or other observable outcome. The Storybook test project already renders stories and checks accessibility, so static examples can stand on their own.

Put the test at the smallest layer that owns the outcome. For example, the Recipe Builder browser suite owns catalog recovery after Retry. An Alert story teaches where a recovery action belongs.

Keep `play` on the story when it demonstrates the intent and leaves the canvas useful for review. If a test needs specialized setup or leaves the canvas in a different state, use a separate fixture. To make it test-only, add `!dev` and `!autodocs` and keep the default `test` tag.

Check agreed layout requirements directly. For example, assert that a recovery button fits inside a narrow alert and retains its touch target. Review emphasis, spacing, and legibility in the canvas. Use human review for visual judgment and explicit assertions for measurable requirements.

## Share examples with coding agents

Regular stories under `stories/components/atoms/`, `molecules/`, and `organisms/` appear in the reviewed component manifest automatically. Add `draft` or `!manifest` to exclude a shared example. Test stories tagged `!dev` are excluded from the manifest. `!autodocs` controls the Docs tab independently.

Use Controls to explore component props. Edit shared examples in source and review the rendered story and usage together. For a feature story that needs **Save** in local development, set `parameters.controls.disableSaveFromUI: false` on its metadata. After review, expose an individual feature story with `tags: ["manifest"]` and `parameters.controls.disableSaveFromUI: true`.

Open drafts in the sidebar and run interaction checks from the test panel. Check the usage the Storybook CLI returns for any example that depends on a fixture, loader, or router.

Run `bun run --cwd apps/docs test:storybook` and check the canvas at widths relevant to the example. From `apps/docs`, find the story ID with `npx storybook tools docs list --withStoryIds true` and inspect its example with `npx storybook tools docs show-story --storyId <id>`. [Storybook tags](https://storybook.js.org/docs/11/writing-stories/tags), [Storybook interaction tests](https://storybook.js.org/docs/writing-tests/interaction-testing)

## Link an MDX example to Builder or Explorer

Use `BuilderCommand` for a complete `create` command. Use `ExplorerSelection` to show how targets and modules connect. A page can share a local recipe between the two.

```mdx
export const cafe = {
  name: "application",
  targets: ["workspace/root:workspace-alchemy-cafe"],
  bindings: [{
    from: "workspace/root:workspace-alchemy-cafe",
    role: "api",
    to: "cloudflare-worker/backend",
  }],
}

<BuilderCommand {...cafe} flags={{ dryRun: true }} />

<ExplorerSelection {...cafe} />
```

Both examples accept CLI target strings in the order you want them displayed. Use `from` to name one module on its target and `to` to name the target that fills the role. Explorer locks automatic requirements. It defaults to `name="my-app"` and omits Git unless you set `config={{ git: true }}`.

- **Catalogs** default to Official. Use `catalogs={["official", "labs"]}` for Labs, `["official", "author"]` for the catalog starter, or `["greeting"]` for the standalone [Greeting example](stories/components/organisms/__fixtures__/greeting.mdx).
- **Config** accepts `runtime`, `packageManager`, `typescript`, `monorepo`, `lint`, `format`, `test`, `telemetry`, and `git`. Later props replace earlier ones. To keep other settings, use `config={{ ...recipe.config, runtime: "node" }}`.
- **BuilderCommand** requires a project name. Its `runner` defaults to the project runtime’s runner. Override it with `bunx`, `npx`, or `deno`. The `flags` object accepts `yes`, `dryRun`, and `showFiles`. Set `dryRun` to use `showFiles`. Commands longer than 80 characters wrap automatically. Keep `init` and `add` in shell fences.

Write each example on its own line. Use literals, local `export const` declarations, property access, and spreads. The compiler rejects imports used as props, function calls, and unknown options. See the [input schemas](scripts/example-props.ts) for the full contract.

The docs build previews Builder commands in memory and resolves Explorer recipes into blueprints. Invalid examples stop the build at the source line. Markdown readers get the same links with a shell command or a nested list.
