// Inventory checks read actual documentation files from the repository.
// @effect-diagnostics nodeBuiltinImport:off
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Order } from "effect";
import {
  type DocPage,
  docMarkdownPath,
  docPages,
  docsOrigin,
} from "../app/lib/docs-manifest";
import { navigationFor } from "../app/nav.config";
import { generateDocsMarkdown } from "../scripts/docs-markdown";

/** Publishes one synthetic page, read from a temporary content directory. */
const publishPage = (source: string, page: Pick<DocPage, "route" | "source">) =>
  Effect.acquireUseRelease(
    Effect.promise(() => mkdtemp(join(tmpdir(), "docs-markdown-"))),
    (directory) =>
      Effect.gen(function* () {
        yield* Effect.promise(() =>
          writeFile(join(directory, page.source), source),
        );

        return yield* generateDocsMarkdown({
          pages: [
            { ...page, title: "Synthetic", summary: "", group: "Start here" },
          ],
          contentRoot: pathToFileURL(`${directory}/`),
        });
      }),
    (directory) =>
      Effect.promise(() => rm(directory, { recursive: true, force: true })),
  );

const checkDirectoryOrder = (page: string, tree: string) => {
  const fileAtDepth: Array<boolean> = [];

  for (const line of tree.trimEnd().split("\n")) {
    const depth = line.search(/\S/);

    if (depth < 0) continue;

    fileAtDepth.length = depth + 1;

    if (line.trimEnd().endsWith("/")) {
      assert.isNotTrue(
        fileAtDepth[depth],
        page + " lists a file before " + line.trim(),
      );
    } else {
      fileAtDepth[depth] = true;
    }
  }
};

describe("published documentation Markdown", () => {
  const published = Effect.runSync(Effect.cached(generateDocsMarkdown()));

  it("gives catalog authors a reading order separate from project setup", () => {
    const authorPages = navigationFor("/author/publish").flatMap((section) =>
      section.items.map((item) => item.href),
    );

    const projectPages = navigationFor("/getting-started").flatMap((section) =>
      section.items.map((item) => item.href),
    );

    assert.deepEqual(authorPages.slice(0, 2), ["/author", "/author/publish"]);
    assert.include(authorPages, "/author/api/define");
    assert.deepEqual(projectPages.slice(0, 2), ["/docs", "/getting-started"]);
    assert.include(projectPages, "/catalog-registry");
    assert.isEmpty(authorPages.filter((path) => projectPages.includes(path)));
  });

  it.effect(
    "lists directories before sibling files in every published tree",
    Effect.fnUntraced(function* () {
      const assets = yield* published;
      const trees = new Set<string>();

      for (const [page, markdown] of Object.entries(assets)) {
        for (const [, body] of markdown.matchAll(
          /```mermaid\ntreeView-beta\n([\s\S]*?)```/g,
        )) {
          trees.add(page);
          checkDirectoryOrder(page, body ?? "");
        }
      }

      assert.includeMembers(
        [...trees],
        ["/author/publish.md", "/author/modules.md", "/publish-library.md"],
      );
    }),
    30_000,
  );

  it.effect(
    "preserves prerequisites and terminal examples without JSX or terminal colors",
    () =>
      Effect.gen(function* () {
        const assets = yield* published;
        const guide = assets["/getting-started.md"];
        assert.include(guide, "## Before you begin");
        assert.include(
          guide,
          "Check the tools and local ports used in this tutorial.",
        );
        assert.include(guide, "git config --get user.email");
        assert.include(guide, "stack-effect · plan\n\n```text\nPlan");
        assert.include(guide, "Created: 9 files");
        assert.include(guide, '"Hello Effect!"');
        assert.notMatch(guide, /<AnsiTerminal|<DisclosurePanel|className/);
        assert.notInclude(guide, "\u001b");
        assert.include(
          assets["/index.md"],
          "# Scaffold an Effect application.",
        );
        assert.include(
          assets["/index.md"],
          `[Recipe Builder](${docsOrigin}/builder)`,
        );
        assert.include(assets["/how-it-works.md"], "```mermaid");
      }),
    30_000,
  );

  it.effect(
    "keeps the tutorial server unnamed and marks its automatic contracts in the published guides",
    Effect.fnUntraced(function* () {
      const assets = yield* published;
      const tutorial = assets["/getting-started.md"];
      const guide = assets["/how-it-works.md"];

      assert.include(tutorial, "--target server/:server-http-api");
      assert.include(
        tutorial?.replaceAll("\\&", "&"),
        `[Open in Builder](${docsOrigin}/builder?name=my-app&target=server%2F%3Aserver-http-api&target=client-react%2Fclient%3Aclient-react-http-api)`,
      );
      assert.include(guide, "HTTP API Contracts (required)");
      assert.include(guide, `[Open in Explorer](${docsOrigin}/explorer?`);
    }),
    30_000,
  );

  it.effect(
    "preserves fenced source code and GFM while resolving copied documentation links",
    () =>
      Effect.gen(function* () {
        const assets = yield* publishPage(
          `import Component from "component";

# Example

[Plan](/reference/cli/plan#examples) and [This section](#example).

| Option | Value |
| --- | --- |
| root | cwd |

\`\`\`tsx
import { Effect } from "effect";
export const view = <Component value={1} />;
\`\`\`
`,
          { route: "/getting-started", source: "getting-started.mdx" },
        );

        const markdown = assets["/getting-started.md"];
        assert.isDefined(markdown);
        assert.notInclude(markdown, 'import Component from "component";');
        assert.include(markdown, 'import { Effect } from "effect";');
        assert.include(
          markdown,
          "export const view = <Component value={1} />;",
        );
        assert.include(
          markdown,
          `${docsOrigin}/reference/cli/plan.md#examples`,
        );
        assert.include(markdown, `${docsOrigin}/getting-started.md#example`);
        assert.match(markdown, /\| Option\s*\| Value\s*\|/);
      }),
  );

  it.effect.each([
    "<UnknownComponent />",
    "<h1>{secret}</h1>",
    '<Link to="/getting-started">{secret}</Link>',
    "{process.env.SECRET}",
    '<AnsiTerminal title="Example" input={readSecret()} />',
    '<AnsiTerminal title="Example" input={`Value: ${secret}`} />',
  ])(
    "refuses unsupported content instead of evaluating or dropping it: %s",
    (source) =>
      Effect.gen(function* () {
        const failure = yield* publishPage(source, {
          route: "/",
          source: "unsupported.mdx",
        }).pipe(Effect.flip);

        assert.strictEqual(failure._tag, "DocsMarkdownError");
        assert.strictEqual(failure.source, "unsupported.mdx");
        assert.match(String(failure.cause), /Markdown alternative.*1:\d+/);
      }),
  );

  it.effect.each([
    ['<BuilderCommand targets={["server/api"]} />', /name/],
    [
      '<BuilderCommand name="demo" targets={["server/api"]} flags={{showFiles: true}} />',
      /showFiles requires dryRun/,
    ],
    [
      '<ExplorerSelection targets={["server/api"]} selection={[]} />',
      /selection/,
    ],
    [
      '<BuilderCommand name="demo" targets={["server/api:missing"]} />',
      /missing/,
    ],
    [
      '<ExplorerSelection catalogs={["labs"]} targets={["package-ai/ai:package-ai-toolkit-webfetch"]} />',
      /requires the official catalog/,
    ],
    ["<ExplorerSelection targets={loadTargets()} />", /CallExpression/],
    ["<ExplorerSelection {...importedRecipe} />", /local export const/],
  ] as const)(
    "rejects invalid MDX at the example's source line: %s",
    ([source, reason]) =>
      Effect.gen(function* () {
        const failure = yield* publishPage("# Demo\n\n" + source, {
          route: "/demo",
          source: "demo.mdx",
        }).pipe(Effect.flip);

        assert.include(String(failure.cause), "demo.mdx:3:1 <");
        assert.match(String(failure.cause), reason);
      }),
    30_000,
  );

  it.effect(
    "indexes every content page and points only to published Markdown assets",
    () =>
      Effect.gen(function* () {
        const files = yield* Effect.promise(() =>
          readdir(new URL("../app/content/", import.meta.url), {
            recursive: true,
          }),
        );

        assert.deepStrictEqual(
          docPages.map((page) => page.source).toSorted(Order.String),
          files.filter((file) => file.endsWith(".mdx")).toSorted(Order.String),
        );
        const assets = yield* published;
        const paths = docPages.map((page) => docMarkdownPath(page.route));
        assert.strictEqual(new Set(paths).size, paths.length);
        assert.deepStrictEqual(
          Object.keys(assets).toSorted(Order.String),
          [...paths, "/llms.txt"].toSorted(Order.String),
        );
        const index = assets["/llms.txt"];

        const markdownLinks = Array.from(
          index.matchAll(/^- \[[^\]]+\]\((https:\/\/[^)]+\.md)\)/gm),
        ).flatMap(([, url]) =>
          url === undefined ? [] : [new URL(url).pathname],
        );

        assert.deepStrictEqual(markdownLinks, paths);
        assert.strictEqual(markdownLinks[0], "/use-with-coding-agents.md");
        assert.include(assets["/reference/cli/schema.md"], "--root");
        assert.notInclude(assets["/reference/cli/schema.md"], "Generated from");
      }),
    30_000,
  );
});
