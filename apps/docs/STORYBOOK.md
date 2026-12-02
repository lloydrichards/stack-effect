# Author Storybook stories

Use a story to make one design intention independently reviewable. Give the story a name that tells readers when to use the example. Add a short description when the reason for the pattern needs context.

## Choose the scope

Use [Atomic Design](https://atomicdesign.bradfrost.com/chapter-2/) to choose the smallest component or composition that shows the intent. Give an atom the context it needs to explain a treatment, state, or API. Use a composition when the relationship is the point, such as the relative emphasis of two actions. Give a feature workflow its own example when its outcome depends on feature behavior.

Give distinct intentions separate stories so reviewers can open and discuss each one. Use Controls or a playground to explore combinations. Group examples when the comparison itself teaches a rule.

Use existing state attributes such as `data-checked`, `data-panel-open`, and `aria-current` to style a component or reveal its children. Keep the child slots explicit in the story. Keep state that drives a workflow with the caller.

For Recipe Builder components, set `tags: ["!autodocs"]` on the story metadata. Export `Default` first for the typical state, followed by named variants or alternative states.

Use the [CRD authoring guide](https://github.com/lloydrichards/proj_okf-graph/blob/main/.agents/skills/crd/references/authoring.md) to distinguish observed usage from agreed intent. Check real callers for context. Keep API and defaults in the component, the runnable example in the story, and shared visual rules in [DESIGN.md](DESIGN.md). Use OKF for individual design decisions that need durable rationale or requirements. Link to the decision from the story when it helps explain the example.

## Test what users can observe

Name the regression a `play` test should catch. Exercise the same input a user would and assert the visible result, accessible state, focus, or other observable outcome. The Storybook test project already renders stories and checks accessibility, so static examples can stand on their own.

Put the test at the smallest layer that owns the outcome. For example, the Recipe Builder browser suite owns catalog recovery after Retry. An Alert story teaches where a recovery action belongs.

Keep `play` on the story when it demonstrates the intent and leaves the canvas useful for review. If a test needs specialized setup or leaves the canvas in a different state, use a separate fixture. To make it test-only, add `!dev` and `!autodocs` and keep the default `test` tag.

Check agreed layout requirements directly. For example, assert that a recovery button fits inside a narrow alert and retains its touch target. Review emphasis, spacing, and legibility in the canvas. Use human review for visual judgment and explicit assertions for measurable requirements.

## Publish reviewed examples to MCP

Expose Controls for props that help someone explore the story's intent. In local development, use **Save** on a draft to write changes to story source. Use Git review to agree on the shared example.

A human reviewer checks the name, canvas, and usage code before a story becomes discoverable through MCP. In the reviewed story export, set `tags: ["manifest"]` and `parameters.controls.disableSaveFromUI: true`. This keeps the Controls interactive while preventing a draft created through Save from inheriting the opt-in tag. Keep the opt-in on individual stories. Stories are excluded from the manifest by default, including test fixtures and playgrounds.

The MCP connection exposes reviewed story documentation. Open drafts in the Storybook sidebar and use its test panel to run stories locally.

Run `bun run --cwd apps/docs test:storybook` and check the reviewed examples with `docs-list` and `docs-show-story`. Check the canvas at widths relevant to the example. [Storybook tags](https://storybook.js.org/docs/10/writing-stories/tags), [Storybook interaction tests](https://storybook.js.org/docs/writing-tests/interaction-testing)
