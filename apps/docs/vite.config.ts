import mdx from "@mdx-js/rollup";
import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import mdxMermaid from "mdx-mermaid";
import rehypeAutolinkHeadings from "rehype-autolink-headings";
import rehypeSlug from "rehype-slug";
import remarkGfm from "remark-gfm";
import { defineConfig } from "vite";
import remarkTocExport from "./app/lib/remark-toc-export.ts";
import { docsMarkdown } from "./scripts/docs-markdown-plugin.ts";
import { rehypeCode } from "./scripts/rehype-code.ts";

export default defineConfig({
  plugins: [
    docsMarkdown(),
    mdx({
      providerImportSource: "@mdx-js/react",
      remarkPlugins: [remarkGfm, mdxMermaid, remarkTocExport],
      rehypePlugins: [
        rehypeSlug,
        [
          rehypeAutolinkHeadings,
          {
            behavior: "append",
            properties: {
              className: ["subheading-anchor"],
              ariaLabel: "Link to section",
            },
          },
        ],
        rehypeCode,
      ],
    }),
    tailwindcss(),
    reactRouter(),
  ],
  resolve: {
    tsconfigPaths: true,
  },
});
