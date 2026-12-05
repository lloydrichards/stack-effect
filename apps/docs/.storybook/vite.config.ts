// Vite reads the authored story before compiling its render to JavaScript.
// @effect-diagnostics nodeBuiltinImport:off
import { readFile } from "node:fs/promises";
import { parse } from "@babel/parser";
import * as types from "@babel/types";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";

const returnedJsx = (render: types.FunctionExpression) => {
  const expression = render.body.body.findLast((statement) =>
    types.isReturnStatement(statement),
  )?.argument;

  return types.isJSXElement(expression) || types.isJSXFragment(expression)
    ? expression
    : undefined;
};

const authoredText = (source: string, node: types.Node | undefined) => {
  if (node?.start == null || node.end == null) return;

  const { start, end } = node;
  const lineStart = source.lastIndexOf("\n", start) + 1;
  const indent = /^[ \t]*/.exec(source.slice(lineStart, start))?.[0] ?? "";

  return source.slice(start, end).replaceAll(`\n${indent}`, "\n");
};

const storyRenderSources: Plugin = {
  name: "story-render-sources",
  enforce: "pre",
  async load(id) {
    const jsxOnly = id.endsWith("?story-jsx");
    const query = jsxOnly ? "?story-jsx" : "?story-renders";

    if (!id.endsWith(`.stories.tsx${query}`)) return;

    const path = id.slice(0, -query.length);
    this.addWatchFile(path);
    const source = await readFile(path, "utf8");
    const renders: Record<string, string> = {};

    const ast = parse(source, {
      sourceType: "module",
      plugins: ["typescript", "jsx"],
    });

    types.traverseFast(ast, (node) => {
      const render = jsxOnly
        ? node
        : types.isObjectProperty(node) &&
            types.isIdentifier(node.key, { name: "render" })
          ? node.value
          : undefined;

      if (!types.isFunctionExpression(render) || !render.id) return;

      const snippet = authoredText(
        source,
        jsxOnly ? returnedJsx(render) : render,
      );

      if (snippet !== undefined) renders[render.id.name] = snippet;
    });

    return `export default ${JSON.stringify(renders)};`;
  },
};

export default defineConfig({
  plugins: [storyRenderSources, tailwindcss()],
  optimizeDeps: {
    include: [
      "@base-ui/react/accordion",
      "@base-ui/react/field",
      "@base-ui/react/popover",
      "@base-ui/react/radio",
      "@base-ui/react/radio-group",
      "@effect/atom-react",
      "@effect/platform-browser/BrowserWorker",
      "@tanstack/store",
      "effect/reactivity",
      "react-dom",
      "shiki/themes/github-light-high-contrast.mjs",
      "storybook/viewport",
    ],
  },
  resolve: {
    tsconfigPaths: true,
  },
});
