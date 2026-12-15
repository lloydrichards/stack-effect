---
name: stack-effect-jsdocs
description: Write or audit public TypeScript JSDoc for @stack-effect/author and regenerate its API reference. Use for module overviews, exported declarations, examples, and docgen output.
---

# Author API reference

Use the [Effect JSDoc structure](https://github.com/Effect-TS/effect/tree/main/.agents/skills/jsdocs) with the [Stack Effect conventions](../../TASTE.md#public-module-docs). Write for someone looking up one symbol in an editor or on the docs site. Apply `technical-writing` in reference mode and `unslop` when available. Keep each sentence concrete and use the names readers see in code.

## Audit the public API

- Start with [the package exports](../../../packages/author/package.json) and [the authoring contract](../../../.okf/architecture/catalog-authoring-package.md). Edit the public modules in `packages/author/src`. The root barrel re-exports them. Docgen skips the barrel and `internal/`.
- Compare each export with its implementation, tests, and a real call site. Include re-exports, overloads, and both meanings of a shared schema and type name. Check option defaults and errors in the code that handles them.
- Distinguish what runs when the author builds a catalog from what happens when a developer scaffolds a project. Name the actor, the input, and the observable result where the distinction matters. Flag behavior that contradicts the contract separately. Keep documentation edits free of runtime and signature changes.

## Write for lookup

Start each module with a short JSDoc overview before the imports. Explain the task and name the main entry points. Put a multiline JSDoc block on each public declaration. Give the first paragraph enough context to stand alone in a hover. Start a function with an active verb such as `Returns` or `Registers`. For a value or type, describe what it represents. Add short member comments for options or fields whose names and types leave decisions open.

Docgen reads the first overload's comment. Cover every call form there. For a named re-export, put the comment inside the braces, directly above the exported name. A comment above the whole export statement leaves the generated entry blank.

Use the following sections once each, in order, only when they add information. Leave a blank line between paragraphs, bold labels, examples, and tags.

- **When to use** gives a specific reason to choose this API. Name a close alternative if it helps the reader choose.
- **Details** explains defaults, ordering, paths, dependencies, or other behavior the signature leaves out.
- **Gotchas** names a verified constraint or failure, its consequence, and a remedy if one exists.
- **Example** shows a meaningful use in one fenced `ts` block. A short title in parentheses can identify the case.

For a schema, describe the inputs it checks. For its decoded type, link to the schema with `{@link Name}` and describe how callers use the result. Put checks that span several records on the operation that performs them. For errors, explain what failed and which fields locate the cause.

Keep `@deprecated` and `@internal` accurate. State the replacement in the visible prose too. The site marks a deprecated heading but omits the tag message. Use `{@link Symbol}` for related symbols in scope and backticks for other identifiers. The editor resolves these links. Docgen renders the symbol as inline code. Skip `@since`, `@category`, `@stability`, and lists of tags that repeat the signature. Docgen supplies the signature and source link.

## Show the behavior

Use public imports and real options. Prefer `import * as Catalog from "@stack-effect/author"` for examples spanning modules. Keep each example self-contained. Show the relevant choice and explain its effect in prose or a short comment. Avoid placeholders, private helpers, and undeclared variables. Use plain TypeScript fences so the repository can check the examples.

````ts
/**
 * Copies selected files from a catalog directory into the target at the same
 * relative paths.
 *
 * **When to use**
 *
 * Use `copyFiles` when the directory also contains files that stay in the
 * catalog. {@link copyAll} includes the entire directory.
 *
 * **Example** (Keep the build script in its subdirectory)
 *
 * ```ts
 * import * as Catalog from "@stack-effect/author"
 *
 * const files = Catalog.copyFiles("templates/app", [
 *   "README.md",
 *   "scripts/build.ts",
 * ])
 * ```
 */
````

## Check the published result

Run `bun run docs:generate` at the root. It type-checks examples without running them. Verify any claimed output against tests or a separate run. Inspect the changed pages in `apps/docs/app/content/author/api/` for missing summaries, broken links, malformed Markdown, and examples that lost context. Fix the source and regenerate. Keep the generated MDX with the source changes.

Follow the [repository checks](../../../AGENTS.md) and [docs checks](../../../apps/docs/AGENTS.md). To check repeatability with uncommitted edits, compare the generated files before and after a second run. `bun run docs:check` expects those paths to be clean in Git.
