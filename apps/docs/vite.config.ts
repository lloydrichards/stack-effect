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
import { remarkExamples } from "./scripts/remark-examples.ts";

export default defineConfig({
  plugins: [
    docsMarkdown(),
    mdx({
      providerImportSource: "@mdx-js/react",
      remarkPlugins: [remarkGfm, remarkExamples, mdxMermaid, remarkTocExport],
      rehypePlugins: [
        rehypeSlug,
        [
          rehypeAutolinkHeadings,
          {
            behavior: "append",
            properties: {
              className: [
                "inline-flex size-8 items-center justify-center ml-2 align-middle no-underline text-muted-foreground/0",
                "after:font-mono after:text-[0.75em] after:font-bold after:content-['#']",
                "[&:is(:where(h2,h3,h4,h5,h6):hover>*)]:text-primary hover:text-primary focus-visible:text-primary",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              ],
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
