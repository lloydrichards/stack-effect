// Vite reads the authored story before compiling its render to JavaScript.
// @effect-diagnostics nodeBuiltinImport:off
import { readFile } from "node:fs/promises";
import tailwindcss from "@tailwindcss/vite";
import { babelParse, types } from "storybook/internal/babel";
import { defineConfig, type Plugin } from "vite";

const storyRenderSources: Plugin = {
  name: "story-render-sources",
  enforce: "pre",
  async load(id) {
    const suffix = ".stories.tsx?story-renders";

    if (!id.endsWith(suffix)) return;

    const path = id.slice(0, -"?story-renders".length);
    this.addWatchFile(path);
    const source = await readFile(path, "utf8");
    const renders: Record<string, string> = {};
    types.traverseFast(babelParse(source), (node) => {
      if (
        !types.isObjectProperty(node) ||
        !types.isIdentifier(node.key, { name: "render" }) ||
        !types.isFunctionExpression(node.value) ||
        !node.value.id ||
        node.value.start == null ||
        node.value.end == null
      )
        return;

      const { start, end } = node.value;
      const lineStart = source.lastIndexOf("\n", start) + 1;
      const indent = /^[ \t]*/.exec(source.slice(lineStart, start))?.[0] ?? "";
      renders[node.value.id.name] = source
        .slice(start, end)
        .replaceAll(`\n${indent}`, "\n");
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
