import { fileURLToPath } from "node:url";
import { Schema, Predicate } from "effect";
import { fromJs } from "esast-util-from-js";
import type { List, Nodes, Root, RootContent } from "mdast";
import { visit } from "unist-util-visit";
import type { Branch } from "../app/components/catalog-graph/selection-projection";
import { exampleAttributes } from "./example-literals.ts";
import type { resolveExample } from "./recipe-example";

type Compiler = { resolveExample: typeof resolveExample };

type Example = Awaited<ReturnType<typeof resolveExample>>;

type Element = Extract<Nodes, { type: "mdxJsxFlowElement" }>;

// Vite resolves the same TypeScript workspace imports as the two app routes.
// Keep the scaffold engine out of the browser and skip startup on ordinary pages.
let compiler: Promise<Compiler> | undefined;

const loadCompiler = async () => {
  const { runnerImport } = await import("vite");

  return (compiler ??= runnerImport<Compiler>(
    fileURLToPath(new URL("./recipe-example.ts", import.meta.url)),
    { configFile: false },
  ).then(({ module }) => module));
};

const markdown = (result: Example): Array<RootContent> => {
  const link = {
    type: "paragraph",
    children: [
      {
        type: "link",
        url: result.href,
        children: [
          {
            type: "text",
            value: "command" in result ? "Open in Builder" : "Open in Explorer",
          },
        ],
      },
    ],
  } satisfies RootContent;

  if ("command" in result)
    return [{ type: "code", lang: "sh", value: result.command }, link];

  const { routes, selected, required } = result.tree;

  const list = (branches: ReadonlyArray<Branch>): List => ({
    type: "list",
    ordered: false,
    spread: false,
    children: branches.map(({ node, children }) => {
      const labels = [
        node.source,
        required.includes(node.id) && !selected.includes(node.id) && "required",
      ].filter(Boolean);

      const value = labels.length
        ? `${node.title} (${labels.join(", ")})`
        : node.title;

      return {
        type: "listItem",
        spread: false,
        children: [
          { type: "paragraph", children: [{ type: "text", value }] },
          ...(children.length ? [list(children)] : []),
        ],
      };
    }),
  });

  return [list(routes.map(({ branch }) => branch)), link];
};

const prepared = (result: Example): Element["attributes"] =>
  Object.entries(result).map(([name, data]) => {
    if (Predicate.isString(data))
      return { type: "mdxJsxAttribute", name, value: data };

    const value = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown))(
      data,
    );

    return {
      type: "mdxJsxAttribute",
      name,
      value: {
        type: "mdxJsxAttributeValueExpression",
        value,
        data: { estree: fromJs("(" + value + ")") },
      },
    };
  });

export const expandExamples = async (
  tree: Root,
  file: string,
  format: "mdx" | "markdown",
) => {
  const attributes = exampleAttributes(tree);
  const jobs: Array<Promise<void>> = [];
  visit(tree, (node, _, parent) => {
    if (node.type !== "mdxJsxFlowElement" && node.type !== "mdxJsxTextElement")
      return;
    const tag = node.name;

    if (!parent || (tag !== "BuilderCommand" && tag !== "ExplorerSelection"))
      return;

    const expand = async () => {
      try {
        if (node.type !== "mdxJsxFlowElement" || node.children.length)
          throw new Error("Place the example on its own line without children");
        const props = attributes(node);
        const api = await loadCompiler();
        const result = await api.resolveExample(tag, props);

        if (format === "mdx") node.attributes = prepared(result);
        else {
          const siblings: Array<Nodes> = parent.children;
          siblings.splice(siblings.indexOf(node), 1, ...markdown(result));
        }
      } catch (cause) {
        const start = node.position?.start;
        throw new Error(
          `${file}:${start?.line}:${start?.column} <${tag}> ${String(cause)}`,
          { cause },
        );
      }
    };

    jobs.push(expand());
  });
  await Promise.all(jobs);
};

export const remarkExamples = () => (tree: Root, file: { path?: string }) =>
  expandExamples(tree, file.path ?? "MDX", "mdx");
