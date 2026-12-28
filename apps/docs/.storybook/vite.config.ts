// Vite reads the authored story before compiling its render to JavaScript.
import { readFile } from "node:fs/promises";
import { parse } from "@babel/parser";
import * as types from "@babel/types";
import tailwindcss from "@tailwindcss/vite";
import { Predicate } from "effect";
import { defineConfig, type Plugin } from "vite";
import { docsOrigin } from "../app/lib/docs-manifest.ts";

const returnedJsx = (render: types.FunctionExpression) => {
  const expression = render.body.body.findLast((statement) =>
    types.isReturnStatement(statement),
  )?.argument;

  return types.isJSXElement(expression) || types.isJSXFragment(expression)
    ? expression
    : undefined;
};

const authoredText = (source: string, node: types.Node | undefined) => {
  const start = node?.start;
  const end = node?.end;

  if (Predicate.isNullish(start) || Predicate.isNullish(end)) return;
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

    types.traverseFast(ast, (render) => {
      if (!types.isFunctionExpression(render) || !render.id) return;

      const snippet = authoredText(
        source,
        jsxOnly ? returnedJsx(render) : render,
      );

      if (snippet !== undefined) renders[render.id.name] = snippet;
    });

    return `
      const sources = ${JSON.stringify(renders)};
      export function ${jsxOnly ? "jsxSource" : "renderSource"}(name) {
        if (!Object.hasOwn(sources, name)) throw new Error("Missing story source for " + name);
        return sources[name];
      }
    `;
  },
};

export default defineConfig(({ command }) => ({
  // The docs build already serves the registry and schemas at the site root.
  publicDir: command === "build" ? false : "public",
  // Storybook has no Builder or Explorer routes of its own.
  define: {
    "import.meta.env.VITE_DOCS_ORIGIN": JSON.stringify(docsOrigin),
  },
  plugins: [storyRenderSources, tailwindcss()],
  resolve: {
    tsconfigPaths: true,
  },
}));
