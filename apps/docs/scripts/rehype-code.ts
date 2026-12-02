import {
  transformerNotationDiff,
  transformerNotationFocus,
  transformerNotationHighlight,
} from "@shikijs/transformers";
import rehypePrettyCode, { type Options } from "rehype-pretty-code";

export const rehypeCode = [
  rehypePrettyCode,
  {
    theme: { dark: "github-dark", light: "github-light-high-contrast" },
    keepBackground: false,
    transformers: [
      transformerNotationDiff(),
      transformerNotationHighlight(),
      transformerNotationFocus(),
    ],
  },
] satisfies [typeof rehypePrettyCode, Options];
